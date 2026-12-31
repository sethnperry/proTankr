"use client";
// app/planner/components/trip/CancelTripSheet.tsx
//
// Cancel a load in progress. Built for a driver who is already short on hours: one screen, one tap for the reason, one
// red button. Six common reasons are big buttons (more behind a link; picking several is still allowed, kept in the
// order picked). The time is now, the place is known, and the truck's odometer comes from the tracker (shown, fixable,
// never a separate pop-out). Managers see cancelled loads and their reasons on the Dispatch Dashboard.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { cancelReasonLabel, cancelReasonList } from "@/lib/trips/cancelReasons";
import { issueEnabled } from "@/lib/trips/issueOptions";
import { useIssueOptionsVersion } from "@/lib/trips/useIssueOptions";
import { cleanOdometer, odometerProblem } from "@/lib/moves/emptyMoves";
import { fieldInput, fromLocalInput, muted, toLocalInput } from "./tripUi";

export type CancelTripSubmit = {
  reasons: string[];
  note: string | null;
  returnedTo: string | null;
  endMiles: number | null;
  cancelledAt: string;
};

/** The six most common, one tap each. */
export const QUICK_CANCEL_CODES = ["out_of_allocation", "out_of_product", "long_line", "hours_of_service", "traffic", "other"] as const;
// The standard "Out of Hours (HOS)" is shortened on its big button; a company's own wording is shown as written.
const quickLabel = (code: string) => (code === "hours_of_service" && cancelReasonLabel(code) === "Out of Hours (HOS)" ? "Out of hours" : cancelReasonLabel(code));

export function CancelTripSheet({ open, title, busy, error, hasTruck, odometerGuess, odometerLoading, odometerFloor, onSubmit, onClose }: {
  open: boolean;
  title: string; // e.g. "Order 4792811"
  busy: boolean;
  error: string | null;
  hasTruck: boolean;
  odometerGuess: number | null;
  odometerLoading: boolean;
  odometerFloor: number | null;
  onSubmit: (v: CancelTripSubmit) => void;
  onClose: () => void;
}) {
  useIssueOptionsVersion();
  const [picked, setPicked] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");
  const [earlier, setEarlier] = useState(false);
  const [at, setAt] = useState("");
  const [odoText, setOdoText] = useState<string | null>(null); // null = use the tracker's reading
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked([]); setMore(false); setShowNote(false); setNote(""); setEarlier(false); setOdoText(null); setErr(null);
    setAt(toLocalInput(new Date().toISOString()));
  }, [open]);

  const toggle = (code: string) => setPicked((p) => (p.includes(code) ? p.filter((c) => c !== code) : [...p, code]));
  const noteNeeded = picked.includes("other");

  const submit = () => {
    if (picked.length === 0) return setErr("Tap a reason.");
    if (noteNeeded && !note.trim()) { setShowNote(true); return setErr("Add a short note for Other."); }
    let endMiles: number | null = null;
    if (odoText != null && odoText.trim()) {
      const p = odometerProblem(odoText, odometerFloor);
      if (p) return setErr(p);
      endMiles = Number(cleanOdometer(odoText));
    } else if (odometerGuess != null) endMiles = odometerGuess;
    const when = earlier ? fromLocalInput(at) : new Date().toISOString();
    if (!when) return setErr("Enter the time.");
    onSubmit({ reasons: picked, note: note.trim() || null, returnedTo: null, endMiles, cancelledAt: when });
  };

  const { quick, rest } = cancelReasonList(issueEnabled);
  const btn = (code: string, label: string) => {
    const n = picked.indexOf(code), on = n >= 0;
    return (
      <button key={code} type="button" onClick={() => { toggle(code); setErr(null); }}
        style={{ padding: "18px 10px", fontSize: 16, fontWeight: 800, borderRadius: 2, cursor: "pointer", color: "#fff", border: on ? "1px solid rgba(248,113,113,0.8)" : "1px solid rgba(255,255,255,0.18)", background: on ? "rgba(248,113,113,0.14)" : "#121213", position: "relative" }}>
        {label}
        {on && picked.length > 1 && <span style={{ position: "absolute", top: 6, right: 8, fontSize: 12, fontWeight: 900, color: "#f87171" }}>{n + 1}</span>}
      </button>
    );
  };
  const link: React.CSSProperties = { background: "none", border: "none", padding: 0, color: muted, textDecoration: "underline", cursor: "pointer", fontSize: 14 };
  const shownErr = err || error;
  const odo = odoText != null ? odoText : odometerGuess != null ? Math.round(odometerGuess).toLocaleString("en-US") : "";

  return (
    <FullscreenModal open={open} title={`Cancel ${title}`} onClose={onClose} footer={null}>
      <div style={{ padding: "0 16px 24px" }}>
        {shownErr && <div style={{ color: "#f87171", fontSize: 15, fontWeight: 700, marginBottom: 10 }}>{shownErr}</div>}
        <div style={{ fontSize: 13, color: muted, marginBottom: 8 }}>Why? Tap one (more than one is fine).</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {quick.map((r) => btn(r.code, quickLabel(r.code)))}
        </div>
        {!more ? <div style={{ marginTop: 10 }}><button type="button" style={link} onClick={() => setMore(true)}>More reasons</button></div> : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>{rest.map((r) => btn(r.code, r.label))}</div>
        )}
        {picked.length > 1 && <div style={{ fontSize: 13, color: muted, marginTop: 8 }}>In order: {picked.map(quickLabel).join(" → ")}</div>}

        {(showNote || noteNeeded) ? (
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={noteNeeded ? "What happened?" : "Note (optional)"} style={{ ...fieldInput, resize: "vertical", marginTop: 12 }} />
        ) : <div style={{ marginTop: 12 }}><button type="button" style={link} onClick={() => setShowNote(true)}>Add a note</button></div>}

        {hasTruck && (
          <div style={{ marginTop: 14, padding: "10px 12px", border: "1px solid rgba(255,255,255,0.14)", background: "#0f0f10", display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 13, color: muted }}>Truck odometer</span>
            <input inputMode="decimal" value={odoText != null ? odoText : odo} placeholder={odometerLoading ? "Reading…" : "From the dash (optional)"}
              onFocus={(e) => { if (odoText == null) { setOdoText(odo.replace(/,/g, "")); e.currentTarget.select(); } }} onChange={(e) => setOdoText(e.target.value)}
              style={{ flex: 1, minWidth: 0, background: "transparent", border: "none", color: "#fff", fontSize: 18, fontWeight: 800, textAlign: "right" }} />
          </div>
        )}
        <div style={{ marginTop: 8, fontSize: 13, color: muted }}>
          {earlier ? null : <>Cancelled now. <button type="button" style={link} onClick={() => setEarlier(true)}>Cancelled earlier?</button></>}
          {earlier && <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} style={{ ...fieldInput, marginTop: 4 }} />}
        </div>

        <button aria-busy={!!busy} type="button" onClick={submit} disabled={busy}
          style={{ width: "100%", marginTop: 18, padding: "18px 0", borderRadius: 2, border: "none", background: "#f87171", color: "#000", fontSize: 18, fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase", cursor: "pointer", opacity: busy || picked.length === 0 ? 0.55 : 1 }}>
          {busy ? "Saving…" : "Cancel load"}
        </button>
        <div style={{ fontSize: 12, color: muted, marginTop: 8, textAlign: "center" }}>Your manager sees the reason. You can hide it from your own Trips list afterward.</div>
      </div>
    </FullscreenModal>
  );
}
