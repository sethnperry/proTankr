"use client";
// app/planner/components/expiry/ExpiryFixSheet.tsx
//
// Tap an item in the Expirations chip and correct it here: the new date and, if you have it, a photo or document of the
// renewed card or permit. It saves to the record the rest of the app reads (lib/expiry/fixRecords.ts).

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { EXPIRY_COLOR, expiryStateForDays, daysUntilIso } from "@/lib/expiry";
import { loadFix, saveFix, type FixCtx, type FixLoaded, type FixTarget } from "@/lib/expiry/fixRecords";

const muted = "rgba(255,255,255,0.55)";
const hair = "rgba(255,255,255,0.14)";
const lab: React.CSSProperties = { fontSize: 13, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: muted, marginBottom: 6 };

export function ExpiryFixSheet({ target, ctx, onClose, onSaved }: { target: FixTarget | null; ctx: FixCtx; onClose: () => void; onSaved: () => void }) {
  const [loaded, setLoaded] = useState<FixLoaded | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [date, setDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    let alive = true;
    setLoaded(null); setState("loading"); setDate(""); setFile(null); setErr(null);
    void loadFix(target, ctx).then((r) => {
      if (!alive) return;
      if (!r) { setState("missing"); return; }
      setLoaded(r); setDate(r.date ?? ""); setState("ready");
    }).catch(() => { if (alive) setState("missing"); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  if (!target) return null;
  const days = date ? daysUntilIso(date) : null;
  const st = days == null ? null : expiryStateForDays(days);
  const changed = !!loaded && (date || "") !== (loaded.date ?? "");

  const save = async () => {
    if (!loaded || busy) return;
    if (!date) { setErr("Pick the new expiration date."); return; }
    setBusy(true); setErr(null);
    const e = await saveFix(target, loaded, ctx, { date, file });
    setBusy(false);
    if (e) { setErr(e); return; }
    onSaved();
    onClose();
  };

  return (
    <FullscreenModal open title={loaded?.title ?? "Correct this"} onClose={onClose} footer={null}>
      {state === "loading" && <div style={{ color: muted, fontSize: 16 }}>Loading…</div>}
      {state === "missing" && <div style={{ color: muted, fontSize: 16, lineHeight: 1.45 }}>Couldn't find this record to edit here. Change it where it's kept (the Cards tab or the equipment Binder).</div>}
      {state === "ready" && loaded && (
        <>
          <div style={{ fontSize: 16, marginBottom: 16, color: "rgba(255,255,255,0.8)" }}>
            On file: <b>{loaded.date ?? "no date"}</b>
            {loaded.date && daysUntilIso(loaded.date) != null && (() => { const d = daysUntilIso(loaded.date)!; return <span style={{ color: EXPIRY_COLOR[expiryStateForDays(d)], fontWeight: 700 }}> · {d < 0 ? `expired ${-d} days ago` : `${d} days left`}</span>; })()}
          </div>

          <label style={{ display: "block", marginBottom: 18 }}>
            <div style={lab}>New expiration date</div>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              style={{ width: "100%", boxSizing: "border-box", padding: 12, fontSize: 20, color: "#fff", background: "rgba(255,255,255,0.06)", border: `1px solid ${hair}`, borderRadius: 0, colorScheme: "dark" }} />
            {changed && st && days != null && <div style={{ marginTop: 6, fontSize: 14, color: EXPIRY_COLOR[st], fontWeight: 700 }}>{days < 0 ? `Still ${-days} days past due` : `${days} days from today`}</div>}
          </label>

          {loaded.canUpload ? (
            <div style={{ marginBottom: 18 }}>
              <div style={lab}>{loaded.hasDoc ? "Replace the document (optional)" : "Add a document (optional)"}</div>
              <label style={{ display: "block", padding: "14px 0", textAlign: "center", border: `1px dashed ${hair}`, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>
                {file ? `✓ ${file.name}` : loaded.acceptPdf ? "Take a photo or choose a file" : "Take a photo or choose a picture"}
                <input type="file" accept={loaded.acceptPdf ? "image/*,application/pdf" : "image/*"} style={{ display: "none" }}
                  onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ""; setFile(f); }} />
              </label>
              {file && <button type="button" onClick={() => setFile(null)} style={{ display: "block", margin: "8px auto 0", background: "none", border: "none", color: muted, fontSize: 14, cursor: "pointer" }}>Remove</button>}
              {loaded.hasDoc && !file && <div style={{ marginTop: 6, fontSize: 14, color: muted }}>A document is already on file; adding one replaces it.</div>}
            </div>
          ) : (
            <div style={{ marginBottom: 18, fontSize: 14, color: muted }}>This kind of record keeps a date only.</div>
          )}

          {err && <div style={{ color: "#f87171", fontSize: 15, marginBottom: 12 }}>{err}</div>}
          <button type="button" disabled={busy || !changed && !file} onClick={() => void save()} aria-busy={busy}
            style={{ width: "100%", padding: "17px 0", border: "none", background: "#fff", color: "#000", fontSize: 17, fontWeight: 900, letterSpacing: "0.04em", cursor: "pointer", opacity: busy || (!changed && !file) ? 0.5 : 1 }}>
            {busy ? "Saving…" : "SAVE"}
          </button>
          <button type="button" onClick={onClose} style={{ display: "block", margin: "14px auto 0", background: "none", border: "none", color: muted, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
        </>
      )}
    </FullscreenModal>
  );
}
