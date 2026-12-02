"use client";
// app/superadmin/HealthModal.tsx
//
// How the platform is doing: who used the app, which build their phones are on, whether the scheduled jobs ran, what failed in
// the last day, and the audit log of what admins changed.

import React from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useDashLook } from "@/app/planner/home/dashLook";
import { ageText } from "@/lib/desk/desk";
import { useAuditLog, useHealth } from "@/lib/platform/usePlatform";

export function HealthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useDashLook();
  const h = useHealth(open), audit = useAuditLog(open);
  const now = Date.now();
  const label: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: L.muted, margin: "16px 0 6px" };
  const row = (a: React.ReactNode, b: React.ReactNode, bad?: boolean) => <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14, padding: "6px 0", borderBottom: `1px solid ${L.hairline}`, color: bad ? "#f87171" : undefined }}><span>{a}</span><b>{b}</b></div>;
  const errs = Object.entries(h?.errors_24h ?? {});
  const latest = h?.versions?.[0]?.version;
  return (
    <FullscreenModal open={open} title="Health" onClose={onClose} footer={null}>
      {!h ? <div style={{ fontSize: 14, color: L.muted }}>Loading…</div> : (
        <>
          <div style={label}>Using the app</div>
          {row("Last 24 hours", h.active_24h)}{row("Last 7 days", h.active_7d)}
          <div style={label}>Builds in use (7 days)</div>
          {h.versions.length === 0 && <div style={{ fontSize: 13, color: L.muted }}>Nothing yet. Phones report their build when the app opens.</div>}
          {h.versions.map((v) => row(`${v.version}${v.version === latest ? " · most used" : ""}`, v.n))}
          <div style={label}>Scheduled jobs</div>
          {h.cron.map((c) => row(c.job, c.last ? `${ageText(c.last, now)} ago · ${c.status}` : "never ran", c.status !== "succeeded"))}
          <div style={label}>Last 24 hours</div>
          {errs.length === 0 ? <div style={{ fontSize: 13, color: "#4ade80" }}>No errors logged.</div> : errs.map(([k, n]) => row(k.replace(/_/g, " "), n, true))}
          {row("Phones that can't sync (open)", h.stale_phones, h.stale_phones > 0)}
        </>
      )}
      <div style={label}>Audit log</div>
      {audit.length === 0 && <div style={{ fontSize: 13, color: L.muted }}>No admin changes recorded yet.</div>}
      {audit.map((a) => <div key={a.audit_id} style={{ fontSize: 12, padding: "6px 0", borderBottom: `1px solid ${L.hairline}` }}><span style={{ color: L.muted }}>{ageText(a.at, now)} ago · </span>{a.action}{a.target_type ? ` · ${a.target_type}` : ""} <span style={{ color: L.muted }}>{JSON.stringify(a.detail).slice(0, 90)}</span></div>)}
    </FullscreenModal>
  );
}
