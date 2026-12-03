"use client";
// app/planner/components/trip/TripsMenuSheet.tsx
//
// The Plan button on the Driver Dashboard: every trip and move the driver holds today, in order, each one opening its own
// edit screen, then + Add load. Cancelling lives inside each edit screen, not here, so nothing is a stray tap away.

import React from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { RADIUS } from "@/lib/ui/look";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.16)";
export type TripsMenuRow = { key: string; label: string; sub: string; tag?: string | null; onClick: () => void };

export function TripsMenuSheet({ open, onClose, rows, onAddLoad, finishedToday = 0, onSeeFinished }: { open: boolean; onClose: () => void; rows: TripsMenuRow[]; onAddLoad: () => void; finishedToday?: number; onSeeFinished?: () => void }) {
  return (
    <FullscreenModal open={open} title="Plan" onClose={onClose} footer={null}>
      <div style={{ padding: "0 16px 20px" }}>
        {!rows.length && <div style={{ fontSize: 14, color: MUTE, marginBottom: 12 }}>Nothing lined up yet.</div>}
        {rows.map((r) => (
          <button key={r.key} type="button" onClick={() => { onClose(); r.onClick(); }}
            style={{ display: "block", width: "100%", textAlign: "left", padding: "14px", marginBottom: 8, background: "#121213", border: `1px solid ${HAIR}`, color: "#fff", cursor: "pointer", borderRadius: RADIUS }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 16, fontWeight: 800 }}>{r.label}</span>
              {r.tag && <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "#93c5fd" }}>{r.tag}</span>}
            </div>
            <div style={{ fontSize: 13, color: MUTE, marginTop: 3 }}>{r.sub}</div>
          </button>
        ))}
        <button type="button" onClick={() => { onClose(); onAddLoad(); }}
          style={{ width: "100%", padding: "15px 0", marginTop: 6, background: "#fff", color: "#000", border: "none", borderRadius: RADIUS, fontSize: 15, fontWeight: 900, cursor: "pointer" }}>+ Add load</button>
        {finishedToday > 0 && onSeeFinished && (
          <button type="button" onClick={() => { onClose(); onSeeFinished(); }}
            style={{ display: "block", margin: "16px auto 0", background: "none", border: "none", color: MUTE, textDecoration: "underline", fontSize: 14, cursor: "pointer" }}>
            {finishedToday} finished today · View
          </button>
        )}
      </div>
    </FullscreenModal>
  );
}
