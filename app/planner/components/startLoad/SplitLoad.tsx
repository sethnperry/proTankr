"use client";
// app/planner/components/startLoad/SplitLoad.tsx
//
// Split load, in Begin Trip and Edit Trip: another terminal on the same trip. Pick the terminal here (a search over the
// catalog, no change to the Planner's own terminal), and an order number only if this pickup loads under a different one.
// Which compartments load there is chosen on arrival, with what is already aboard counted in the weight.

import React, { useMemo, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useTerminalsCatalog } from "@/lib/queries/useTerminalsCatalog";
import type { StartLoadExtraPickup } from "@/lib/trips/tripLogic";
import { addBtn, hair, removeBtn, Line } from "./ui";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.14)";
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "11px 12px", fontSize: 16, color: "#fff", background: "#0a0a0b", border: `1px solid ${HAIR}`, borderRadius: 0 };

export function TerminalSplitPicker({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (p: StartLoadExtraPickup) => void }) {
  const { data: terminals } = useTerminalsCatalog();
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<{ id: string; name: string; city: string | null; state: string | null } | null>(null);
  const [order, setOrder] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return terminals.filter((x) => x.active !== false && (!t || `${x.terminal_name ?? ""} ${x.city ?? ""} ${x.state ?? ""}`.toLowerCase().includes(t))).slice(0, 60);
  }, [terminals, q]);
  const done = () => {
    if (!pick) return;
    onAdd({ terminalId: pick.id, name: pick.name, city: pick.city, state: pick.state, orderNumber: order.trim() || null });
    setPick(null); setOrder(""); setQ(""); onClose();
  };
  return (
    <FullscreenModal open={open} title="Split load: next terminal" onClose={() => { setPick(null); onClose(); }} footer={null}>
      {!pick ? (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search terminal or city" autoCapitalize="none" style={{ ...field, marginBottom: 10 }} />
          {list.map((t) => (
            <button key={t.terminal_id} type="button" onClick={() => setPick({ id: t.terminal_id, name: t.terminal_name ?? "Terminal", city: t.city, state: t.state })}
              style={{ display: "block", width: "100%", textAlign: "left", padding: "12px 14px", marginBottom: 6, border: `1px solid ${HAIR}`, background: "rgba(255,255,255,0.04)", color: "#fff", cursor: "pointer" }}>
              <span style={{ fontWeight: 800 }}>{t.terminal_name ?? "Terminal"}</span>
              <span style={{ color: MUTE }}> · {[t.city, t.state].filter(Boolean).join(", ")}</span>
            </button>
          ))}
          {list.length === 0 && <div style={{ color: MUTE, fontSize: 14 }}>No terminal matches.</div>}
        </>
      ) : (
        <>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{pick.name}</div>
          <div style={{ color: MUTE, fontSize: 13, marginBottom: 14 }}>{[pick.city, pick.state].filter(Boolean).join(", ")}</div>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: MUTE, marginBottom: 6 }}>Order number, only if it's a different order</div>
          <input value={order} onChange={(e) => setOrder(e.target.value)} placeholder="Same order as the trip" inputMode="numeric" style={field} />
          <button type="button" onClick={done} style={{ width: "100%", marginTop: 14, padding: "15px 0", border: "none", background: "#fff", color: "#000", fontSize: 15, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", cursor: "pointer" }}>Add this pickup</button>
          <button type="button" onClick={() => setPick(null)} style={{ width: "100%", marginTop: 8, padding: "13px 0", border: `1px solid ${HAIR}`, background: "transparent", color: "#fff", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>Pick a different terminal</button>
        </>
      )}
    </FullscreenModal>
  );
}

/** The extra pickups as rows under the first Pickup line. A saved pickup that has been used can't be removed. */
export function SplitLoadLines({ pickups, used, onRemove }: { pickups: StartLoadExtraPickup[]; used: Set<string>; onRemove: (i: number) => void }) {
  return (
    <>
      {pickups.map((p, i) => (
        <div key={`xp-${p.pickupId ?? i}`} style={{ display: "flex", alignItems: "center", borderBottom: hair }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Line label={`Pickup ${i + 2}`} value={[p.name, [p.city, p.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || null} sub={p.orderNumber ? `Order ${p.orderNumber}` : null} onTap={() => undefined} last />
          </div>
          {!(p.pickupId && used.has(p.pickupId)) && <button type="button" aria-label="Remove pickup" style={{ ...removeBtn, paddingLeft: 10 }} onClick={() => onRemove(i)}>Remove</button>}
        </div>
      ))}
    </>
  );
}

/** The bottom row: split the load across terminals, or the delivery across stops. */
export function SplitButtons({ onAddPickup, onAddDelivery }: { onAddPickup: (p: StartLoadExtraPickup) => void; onAddDelivery: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
        <button type="button" style={addBtn} onClick={() => setOpen(true)}>+ Split load</button>
        <button type="button" style={addBtn} onClick={onAddDelivery}>+ Split delivery</button>
      </div>
      <TerminalSplitPicker open={open} onClose={() => setOpen(false)} onAdd={onAddPickup} />
    </>
  );
}
