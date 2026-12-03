"use client";
// app/planner/components/trip/CancelDispatchedSheet.tsx
//
// Cancelling a load that was lined up but not begun, from inside its edit screen. One reason, one confirm. The cancel keeps
// the load on the record with who cancelled it and why.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { RADIUS } from "@/lib/ui/look";

const HAIR = "rgba(255,255,255,0.16)";
const REASONS: [string, string][] = [["dispatch_cancelled", "Dispatch cancelled it"], ["customer_cancelled", "Customer cancelled"], ["entered_by_mistake", "Added by mistake"], ["equipment", "Equipment problem"], ["traffic", "Traffic"], ["weather", "Weather"], ["other", "Other"]];

export function CancelDispatchedSheet({ open, label, onClose, onConfirm }: { open: boolean; label: string; onClose: () => void; onConfirm: (reason: string, note: string | null) => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => { if (open) { setReason(null); setNote(""); } }, [open]);
  const ok = !!reason && (reason !== "other" || note.trim().length > 0);
  return (
    <FullscreenModal open={open} title="Cancel this trip?" onClose={onClose} footer={null}>
      <div style={{ padding: "0 16px 20px" }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{label}</div>
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", margin: "4px 0 14px" }}>It stays on the record, marked cancelled with your reason. Dispatch sees it.</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {REASONS.map(([id, l]) => <button key={id} type="button" onClick={() => setReason(id)} style={{ padding: "11px 14px", fontSize: 14, fontWeight: 800, border: `1px solid ${reason === id ? "#fff" : HAIR}`, background: reason === id ? "#fff" : "transparent", color: reason === id ? "#000" : "#fff", cursor: "pointer", borderRadius: RADIUS }}>{l}</button>)}
        </div>
        {reason === "other" && <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened?" style={{ width: "100%", boxSizing: "border-box", marginTop: 8, background: "#0f0f10", color: "#fff", border: `1px solid ${HAIR}`, borderRadius: RADIUS, fontSize: 16, padding: "12px 14px" }} />}
        <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
          <button type="button" onClick={onClose} style={{ flex: 1, padding: "14px 0", background: "transparent", color: "#fff", border: `1px solid ${HAIR}`, borderRadius: RADIUS, fontWeight: 800, cursor: "pointer" }}>Keep it</button>
          <button type="button" disabled={!ok} onClick={() => reason && onConfirm(reason, note.trim() || null)} style={{ flex: 1, padding: "14px 0", background: "#f87171", color: "#000", border: "none", borderRadius: RADIUS, fontWeight: 900, cursor: "pointer", opacity: ok ? 1 : 0.4 }}>Cancel trip</button>
        </div>
      </div>
    </FullscreenModal>
  );
}
