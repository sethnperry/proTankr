"use client";
// app/planner/components/trip/EmptyOrderCard.tsx
//
// "Truck empty. Close order?" Shown when nothing is aboard any more but stops are still planned on the trip (a split
// delivery that was covered at the first stop, a customer who took it all). Closing cancels the unused stops (kept on
// the record) and completes the trip; keeping them leaves the trip as it is.

import React, { useState } from "react";

const HAIR = "rgba(255,255,255,0.14)";

export function EmptyOrderCard({ stops, onClose, onKeep }: { stops: string[]; onClose: () => Promise<void> | void; onKeep: () => void }) {
  const [busy, setBusy] = useState(false);
  const btn = (primary: boolean): React.CSSProperties => ({ flex: 1, padding: "12px 0", fontSize: 14, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", cursor: "pointer", border: primary ? "none" : `1px solid ${HAIR}`, background: primary ? "#fff" : "transparent", color: primary ? "#000" : "#fff" });
  return (
    <div style={{ marginBottom: 14, padding: 12, border: "1px solid rgba(251,191,36,0.55)", background: "#121213" }}>
      <div style={{ fontSize: 15, fontWeight: 800 }}>Truck empty. Close order?</div>
      <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 4 }}>
        Nothing is left aboard. {stops.length === 1 ? "This stop is" : "These stops are"} still planned: {stops.join(", ")}. Closing cancels {stops.length === 1 ? "it" : "them"} and finishes the trip.
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button type="button" style={btn(true)} disabled={busy} aria-busy={busy} onClick={async () => { setBusy(true); try { await onClose(); } finally { setBusy(false); } }}>{busy ? "Closing…" : "Close order"}</button>
        <button type="button" style={btn(false)} disabled={busy} onClick={onKeep}>Keep going</button>
      </div>
    </div>
  );
}
