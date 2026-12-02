"use client";
// app/admin/CarrierCard.tsx
//
// The carrier's details (printed at the top of every Delivery Receipt) and the addresses the Order Packet may be sent to.
// Admins edit; everyone else sees nothing here. The Order Packet is internal: a driver can send it only to their own address
// or to an address or @domain listed here.

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

const muted = "rgba(255,255,255,0.5)";
const box: React.CSSProperties = { borderRadius: 2, border: "1px solid rgba(255,255,255,0.10)", background: "rgba(255,255,255,0.03)", padding: 14, marginBottom: 14 };
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 15, color: "#fff", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 2, marginBottom: 8 };

export function CarrierCard({ companyId, isAdmin }: { companyId: string; isAdmin: boolean }) {
  const [f, setF] = useState({ legal_name: "", address: "", phone: "", email: "", dot_number: "", mc_number: "", packet: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!companyId || !isAdmin) return;
    void supabase.from("company_carrier_profile").select("*").eq("company_id", companyId).maybeSingle().then(({ data }) => {
      const r = data as { legal_name?: string; address?: string; phone?: string; email?: string; dot_number?: string; mc_number?: string; packet_recipients?: string[] } | null;
      setF({ legal_name: r?.legal_name ?? "", address: r?.address ?? "", phone: r?.phone ?? "", email: r?.email ?? "", dot_number: r?.dot_number ?? "", mc_number: r?.mc_number ?? "", packet: (r?.packet_recipients ?? []).join(", ") });
    });
  }, [companyId, isAdmin]);
  if (!isAdmin) return null;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true); setMsg(null);
    const packet = [...new Set(f.packet.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^@?[^\s@]+(@[^\s@]+)?\.[^\s@]+$/.test(x) || /^@[^\s@]+\.[^\s@]+$/.test(x)))];
    const t = (v: string) => v.trim() || null;
    const { error } = await supabase.from("company_carrier_profile").upsert({ company_id: companyId, legal_name: t(f.legal_name), address: t(f.address), phone: t(f.phone), email: t(f.email), dot_number: t(f.dot_number), mc_number: t(f.mc_number), packet_recipients: packet, updated_at: new Date().toISOString() });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Saved." });
  };
  return (
    <div style={box}>
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4, color: "#fff" }}>Carrier details and Order Packet recipients</div>
      <div style={{ fontSize: 12, color: muted, marginBottom: 10 }}>The carrier details print at the top of every Delivery Receipt. The Order Packet (PTD and every receipt, with BOLs) can only be emailed to a driver&apos;s own address and the addresses or @domains below.</div>
      <input value={f.legal_name} onChange={set("legal_name")} placeholder="Legal name" style={field} />
      <input value={f.address} onChange={set("address")} placeholder="Address" style={field} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <input value={f.phone} onChange={set("phone")} placeholder="Phone" inputMode="tel" style={field} />
        <input value={f.email} onChange={set("email")} placeholder="Email" inputMode="email" autoCapitalize="none" style={field} />
        <input value={f.dot_number} onChange={set("dot_number")} placeholder="DOT number (optional)" style={field} />
        <input value={f.mc_number} onChange={set("mc_number")} placeholder="MC number (optional)" style={field} />
      </div>
      <input value={f.packet} onChange={set("packet")} placeholder="Order Packet recipients: billing@co.com, @co.com" inputMode="email" autoCapitalize="none" style={field} />
      <button type="button" disabled={busy} aria-busy={busy} onClick={() => void save()} style={{ width: "100%", padding: "12px 0", border: "none", background: "#fff", color: "#000", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>{busy ? "Saving…" : "Save"}</button>
      {msg && <div style={{ color: msg.ok ? "#4ade80" : "#f87171", fontSize: 13, marginTop: 8 }}>{msg.text}</div>}
    </div>
  );
}
