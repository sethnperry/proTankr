"use client";
// app/planner/components/issues/ReportProblemSheet.tsx
//
// "Report a problem", two taps from anywhere: what it's about, how bad, an optional note and photo, Send. Everything the
// app knows (who, where, version, recent taps, trip state) rides along on its own. The report is saved on the phone first,
// so it works with no signal. Below the form: the reporter's own earlier reports and what became of them.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useDashLook } from "@/app/planner/home/dashLook";
import { CameraButton } from "../equipment/AddDocumentSheet";
import { CATEGORIES, SEVERITY_LABEL, STATUS_LABEL, TYPE_LABEL, canSubmit, myOrder, type Severity, type TicketType } from "@/lib/issues/issues";
import { captureContext, submitTicket, uploadTicketFile, useMyTickets } from "@/lib/issues/client";
import { getIssueTripContext } from "@/lib/issues/tripContext";
import { getSetupSession } from "@/lib/setupSession";
import { useQueryClient } from "@tanstack/react-query";

export const REPORT_EVENT = "proTankr:reportProblem";
export const openReportProblem = (detail?: { type?: TicketType; body?: string }) => window.dispatchEvent(new CustomEvent(REPORT_EVENT, { detail }));

export function ReportProblemSheet({ open, onClose, userId, companyId, role }: { open: boolean; onClose: () => void; userId: string; companyId: string | null; role: string | null }) {
  const L = useDashLook();
  const qc = useQueryClient();
  const mine = myOrder(useMyTickets(userId || null, open));
  const [type, setType] = useState<TicketType>("app");
  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setSent(false); setErr(null); } }, [open]);
  const reset = () => { setCategory(""); setSeverity(null); setBody(""); setFiles([]); };

  const chip = (on: boolean, danger?: boolean): React.CSSProperties => ({ border: `1px solid ${on ? (danger ? "#f87171" : "#fff") : L.hairline}`, background: on ? (danger ? "rgba(248,113,113,0.14)" : "#fff") : "transparent", color: on ? (danger ? "#f87171" : "#000") : "#fff", padding: "9px 12px", fontSize: 13, fontWeight: 800, cursor: "pointer", borderRadius: 2 });
  const send = async () => {
    if (!severity || busy) return;
    setBusy(true); setErr(null);
    const uploaded = (await Promise.all(files.slice(0, 3).map((f) => uploadTicketFile(userId, f)))).filter(Boolean) as { path: string; name: string; type: string; size: number }[];
    const ses = getSetupSession();
    const ok = await submitTicket({
      reporterId: userId, companyId, role, type, category: category || "Other", severity, body,
      context: captureContext({ trip: getIssueTripContext(), effectiveUserId: ses?.targetUserId ?? null }), attachments: uploaded,
    });
    setBusy(false);
    if (!ok) { setErr("Couldn't save that. Try again."); return; }
    reset(); setSent(true);
    window.setTimeout(() => void qc.invalidateQueries({ queryKey: ["tickets"] }), 2500);
  };

  return (
    <FullscreenModal open={open} title="Report a problem" onClose={onClose} footer={null}>
      {sent ? (
        <div style={{ ...L.secondary, padding: 16, marginBottom: 14 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>Report sent</div>
          <div style={{ fontSize: 13, color: L.muted, marginTop: 4 }}>It's saved on this phone and goes out as soon as there's signal. You'll hear back here when it's fixed.</div>
          <button type="button" className="dash-press" onClick={() => setSent(false)} style={{ ...L.secondary, marginTop: 12, padding: "10px 14px", color: "#fff", fontWeight: 800, fontSize: 13, cursor: "pointer" }}>Report another</button>
        </div>
      ) : (
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: L.muted, marginBottom: 6 }}>What is it about?</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {(["app", "field"] as TicketType[]).map((t) => <button key={t} type="button" onClick={() => { setType(t); setCategory(""); }} style={chip(type === t)}>{TYPE_LABEL[t]}</button>)}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            {CATEGORIES[type].map((c) => <button key={c} type="button" onClick={() => setCategory(c)} style={chip(category === c)}>{c}</button>)}
          </div>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: L.muted, marginBottom: 6 }}>How bad?</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            {(["blocking", "problem", "idea"] as Severity[]).map((s) => <button key={s} type="button" onClick={() => setSeverity(s)} style={chip(severity === s, s === "blocking")}>{SEVERITY_LABEL[s]}</button>)}
          </div>
          <textarea value={body} rows={3} maxLength={1000} onChange={(e) => setBody(e.target.value)} placeholder="What happened? (Use the microphone on your keyboard if you like.)"
            style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, color: "#fff", background: "rgba(255,255,255,0.05)", border: `1px solid ${L.hairline}`, borderRadius: 2, resize: "none", fontFamily: "inherit" }} />
          {files.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
              {files.map((f, i) => <span key={i} style={{ fontSize: 12, padding: "4px 8px", border: `1px solid ${L.hairline}` }}>{f.name.slice(0, 24)} <button type="button" aria-label="Remove" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} style={{ border: "none", background: "none", color: L.muted, cursor: "pointer" }}>✕</button></span>)}
            </div>
          )}
          {err && <div style={{ color: "#f87171", fontSize: 13, marginTop: 8 }}>{err}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            {files.length < 3 && <CameraButton multiple onFile={(f) => setFiles((x) => [...x, ...f].slice(0, 3))} style={{ ...L.secondary, padding: "13px 14px", fontSize: 13, fontWeight: 800, color: "#fff" }}>Photo</CameraButton>}
            <button type="button" onClick={() => void send()} disabled={busy || !canSubmit({ body, severity, attachments: files })} aria-busy={busy}
              style={{ flex: 1, padding: "13px 0", fontSize: 14, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", background: "#fff", color: "#000", border: "none", cursor: "pointer", opacity: busy || !canSubmit({ body, severity, attachments: files }) ? 0.45 : 1 }}>
              {busy ? "Sending…" : "Send"}
            </button>
          </div>
          {severity === "blocking" && <div style={{ fontSize: 12, color: L.muted, marginTop: 8 }}>ProTankr is told right away.</div>}
        </div>
      )}
      {mine.length > 0 && (
        <div style={{ marginTop: 22 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: L.muted, marginBottom: 6 }}>Your reports</div>
          {mine.slice(0, 8).map((t) => (
            <div key={t.ticket_id} style={{ ...L.secondary, padding: "10px 12px", marginBottom: 6 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                <span style={{ flex: 1, fontSize: 14, fontWeight: 800 }}>{t.category}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: t.status === "resolved" ? "#4ade80" : t.status === "wont_fix" ? L.muted : "#fbbf24" }}>{STATUS_LABEL[t.status]}</span>
              </div>
              {t.body && <div style={{ fontSize: 12, color: L.muted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.body}</div>}
              {(t.resolution_note || t.resolved_in_version) && <div style={{ fontSize: 12, color: "#4ade80", marginTop: 4 }}>{t.resolved_in_version ? `Fixed in version ${t.resolved_in_version}. ` : ""}{t.resolution_note}</div>}
            </div>
          ))}
        </div>
      )}
    </FullscreenModal>
  );
}
