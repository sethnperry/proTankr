"use client";
// app/planner/components/trip/DrSheet.tsx
//
// The Delivery Receipts of a trip, one per delivery per order. Everyone on the trip sees the customer copy (what the customer
// gets). Company staff also see the admin copy, which adds the BOL each line came from. A receipt can be emailed to the
// customer from here. The Order Packet is a separate screen and is never offered here.

import React, { useEffect, useMemo, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { supabase } from "@/lib/supabase/client";
import { buildDrs, drHtml, type Carrier, type DrInput, type DrNames } from "@/lib/trips/dr";
import { sendDeliveryReceipt } from "@/lib/trips/sendDr";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.14)";

export function DrSheet({ open, onClose, tripId, companyId, input, names, staff }: { open: boolean; onClose: () => void; tripId: string; companyId: string; input: DrInput; names: DrNames; staff: boolean }) {
  const [carrier, setCarrier] = useState<Carrier>({ name: null, address: null, phone: null, email: null, dot: null, mc: null });
  const [admin, setAdmin] = useState(false);
  const [to, setTo] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  useEffect(() => {
    if (!open) return;
    void (async () => {
      const [p, c] = await Promise.all([
        supabase.from("company_carrier_profile").select("legal_name,address,phone,email,dot_number,mc_number").eq("company_id", companyId).maybeSingle(),
        supabase.from("companies").select("company_name").eq("company_id", companyId).maybeSingle(),
      ]);
      const r = (p.data ?? null) as { legal_name: string | null; address: string | null; phone: string | null; email: string | null; dot_number: string | null; mc_number: string | null } | null;
      setCarrier({ name: r?.legal_name || (c.data as { company_name?: string } | null)?.company_name || null, address: r?.address ?? null, phone: r?.phone ?? null, email: r?.email ?? null, dot: r?.dot_number ?? null, mc: r?.mc_number ?? null });
    })();
  }, [open, companyId]);
  const drs = useMemo(() => buildDrs(input, names, carrier, staff && admin ? "admin" : "customer"), [input, names, carrier, staff, admin]);
  const key = (d: { deliveryId: string; orderId: string | null }) => `${d.deliveryId}|${d.orderId ?? ""}`;
  const send = async (deliveryId: string, k: string) => {
    const addr = (to[k] ?? "").trim();
    if (!/^\S+@\S+\.\S+$/.test(addr)) return setMsg((m) => ({ ...m, [k]: { ok: false, text: "Enter a valid email address." } }));
    setMsg((m) => ({ ...m, [k]: { ok: true, text: "Sending…" } }));
    const r = await sendDeliveryReceipt(tripId, deliveryId, addr);
    setMsg((m) => ({ ...m, [k]: r.ok ? { ok: true, text: `Sent to ${addr}.` } : { ok: false, text: r.error } }));
  };
  return (
    <FullscreenModal open={open} title="Delivery receipts" onClose={onClose} footer={null}>
      {staff && (
        <button type="button" onClick={() => setAdmin((x) => !x)} aria-pressed={admin}
          style={{ border: `1px solid ${admin ? "#fff" : HAIR}`, background: admin ? "#fff" : "transparent", color: admin ? "#000" : "#fff", padding: "9px 12px", fontSize: 12, fontWeight: 800, cursor: "pointer", marginBottom: 12 }}>
          {admin ? "Showing the admin copy (BOLs shown)" : "Showing the customer copy"} · tap to switch
        </button>
      )}
      {drs.length === 0 && <div style={{ fontSize: 14, color: MUTE }}>No finished deliveries yet.</div>}
      {drs.map((dr) => {
        const k = key(dr);
        return (
          <div key={k} style={{ border: `1px solid ${HAIR}`, background: "#fff", padding: 14, marginBottom: 14 }}>
            <div dangerouslySetInnerHTML={{ __html: drHtml(dr) }} />
            <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
              <input value={to[k] ?? ""} onChange={(e) => setTo((t) => ({ ...t, [k]: e.target.value }))} placeholder="customer@company.com" inputMode="email" autoCapitalize="none"
                style={{ flex: 1, minWidth: 0, padding: "10px 12px", fontSize: 15, border: "1px solid #bbb", color: "#111" }} />
              <button type="button" onClick={() => void send(dr.deliveryId, k)} style={{ padding: "10px 14px", background: "#111", color: "#fff", border: "none", fontWeight: 800, cursor: "pointer" }}>Email</button>
            </div>
            {msg[k] && <div style={{ fontSize: 13, marginTop: 6, color: msg[k].ok ? "#166534" : "#b91c1c" }}>{msg[k].text}</div>}
          </div>
        );
      })}
    </FullscreenModal>
  );
}
