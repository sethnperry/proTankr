"use client";
// app/planner/components/fuel/QuikQReturnSheet.tsx
//
// The one compact sheet shown when the driver comes back from QuikQ: Finished Fueling (gallons optional) or Pump Down.
// No receipt: QuikQ keeps the transaction. "Not yet" just closes it; the stop stays a draft and nothing asks again.

import React from "react";

const hair = "rgba(255,255,255,0.14)";
const muted = "rgba(255,255,255,0.55)";

export function QuikQReturnSheet({ open, summary, gallons, onGallons, showDef, defGallons, onDefGallons, pump, onPump, busy, error, onFinished, onPumpDown, onClose }: {
  open: boolean;
  /** "Truck 25184 · 310,600 mi · Diesel" */
  summary: string;
  gallons: string;
  onGallons: (v: string) => void;
  /** The stop was staged as Diesel + DEF: ask for the DEF gallons too. */
  showDef: boolean;
  defGallons: string;
  onDefGallons: (v: string) => void;
  pump: string;
  onPump: (v: string) => void;
  busy: boolean;
  error: string | null;
  onFinished: () => void;
  onPumpDown: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div role="dialog" aria-label="Back from QuikQ" style={{ position: "fixed", inset: 0, zIndex: 10500, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 480, background: "#111111", border: `1px solid ${hair}`, padding: "18px 16px calc(18px + env(safe-area-inset-bottom))", color: "#fff" }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 2 }}>Back from QuikQ</div>
        <div style={{ fontSize: 17, fontWeight: 700, color: "rgba(255,255,255,0.85)", marginBottom: 10 }}>{summary}</div>
        <div style={{ fontSize: 14, lineHeight: 1.45, color: "#fbbf24", border: "1px solid rgba(251,191,36,0.35)", padding: "9px 11px", marginBottom: 14 }}>
          Temporary: these are optional for now. Until ProTankr can link to QuikQ, fill them in if you want them on your record.
        </div>
        <label style={{ display: "block", marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: muted, marginBottom: 6 }}>Diesel gallons (optional)</div>
          <input inputMode="decimal" value={gallons} onChange={(e) => onGallons(e.target.value)} placeholder="From the pump, if you have it"
            style={{ width: "100%", boxSizing: "border-box", padding: 12, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 18, borderRadius: 0 }} />
        </label>
        {showDef && (
          <label style={{ display: "block", marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: muted, marginBottom: 6 }}>DEF gallons (optional)</div>
            <input inputMode="decimal" value={defGallons} onChange={(e) => onDefGallons(e.target.value)} placeholder="From the DEF pump, if you have it"
              style={{ width: "100%", boxSizing: "border-box", padding: 12, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 18, borderRadius: 0 }} />
          </label>
        )}
        <label style={{ display: "block", marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: muted, marginBottom: 6 }}>Pump # (optional)</div>
          <input inputMode="numeric" value={pump} onChange={(e) => onPump(e.target.value)} placeholder="The pump you used"
            style={{ width: "100%", boxSizing: "border-box", padding: 12, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 18, borderRadius: 0 }} />
        </label>
        {error && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <button type="button" aria-busy={busy} disabled={busy} onClick={onFinished}
          style={{ width: "100%", padding: "17px 0", border: "none", background: "#fff", color: "#000", fontSize: 17, fontWeight: 900, letterSpacing: "0.04em", cursor: "pointer", opacity: busy ? 0.6 : 1 }}>
          {busy ? "Saving…" : "FINISHED FUELING"}
        </button>
        <button type="button" disabled={busy} onClick={onPumpDown}
          style={{ width: "100%", marginTop: 10, padding: "15px 0", background: "transparent", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.5)", fontSize: 15, fontWeight: 800, cursor: "pointer" }}>
          PUMP DOWN
        </button>
        <button type="button" disabled={busy} onClick={onClose}
          style={{ display: "block", margin: "14px auto 0", background: "none", border: "none", color: muted, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
          Not yet
        </button>
      </div>
    </div>
  );
}
