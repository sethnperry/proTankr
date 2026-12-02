"use client";
// app/superadmin/TrafficModal.tsx
//
// The public site: visitors and page views per day, top pages and sources, and the funnel from first visit to paying.
// Numbers come from our own page-view events (no cookies, nothing personal). Vercel's own Web Analytics, which sees
// more (countries, devices), is one tap away.

import React, { useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useDashLook } from "@/app/planner/home/dashLook";
import { funnelRows, trafficSummary } from "@/lib/platform/crm";
import { useFunnel, useTraffic } from "@/lib/platform/usePlatform";

export function TrafficModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useDashLook();
  const [days, setDays] = useState(30);
  const t = trafficSummary(useTraffic(days, open));
  const f = funnelRows(useFunnel(days, open));
  const max = Math.max(1, ...t.days.map((d) => d.visitors)), top = Math.max(1, f[0]?.n ?? 1, ...f.map((x) => x.n));
  const chip = (on: boolean): React.CSSProperties => ({ border: `1px solid ${on ? "#fff" : L.hairline}`, background: on ? "#fff" : "transparent", color: on ? "#000" : "#fff", padding: "8px 12px", fontSize: 12, fontWeight: 800, cursor: "pointer", borderRadius: 2 });
  const label: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: L.muted, margin: "16px 0 6px" };
  const list = (rows: { k: string; n: number }[]) => rows.map((r) => <div key={r.k} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, padding: "5px 0", borderBottom: `1px solid ${L.hairline}` }}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.k}</span><b>{r.n}</b></div>);
  return (
    <FullscreenModal open={open} title="Traffic" onClose={onClose} footer={null}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>{[7, 30, 90].map((d) => <button key={d} type="button" onClick={() => setDays(d)} style={chip(days === d)}>{d} days</button>)}</div>
      <div style={{ fontSize: 14 }}><b style={{ fontSize: 22 }}>{t.visitors}</b> visitors · {t.views} page views</div>
      {t.days.length === 0 ? <div style={{ fontSize: 13, color: L.muted, marginTop: 8 }}>No visits recorded yet. Counting started when this shipped.</div> : (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 64, marginTop: 10 }}>
          {t.days.map((d) => <div key={d.day} title={`${d.day}: ${d.visitors} visitors`} style={{ flex: 1, minWidth: 2, height: `${Math.max(4, (d.visitors / max) * 100)}%`, background: "#fff" }} />)}
        </div>
      )}
      <div style={label}>Funnel</div>
      {f.map((r) => (
        <div key={r.step} style={{ marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{r.label}</span><span><b>{r.n}</b>{r.pct != null && <span style={{ color: L.muted }}> · {r.pct}%</span>}</span></div>
          <div style={{ height: 6, background: "rgba(255,255,255,0.08)", marginTop: 3 }}><div style={{ height: "100%", width: `${Math.max(2, (r.n / top) * 100)}%`, background: r.n ? "#60a5fa" : "transparent" }} /></div>
        </div>
      ))}
      <div style={{ fontSize: 12, color: L.muted }}>Visits to the request form come from page views; accounts, first open, first load and subscribed come from the app itself.</div>
      <div style={label}>Top pages</div>{list(t.pages)}
      <div style={label}>Where visitors came from</div>{list(t.sources)}
      <a href="https://vercel.com/dashboard" target="_blank" rel="noreferrer" style={{ display: "block", marginTop: 18, padding: "12px 14px", textAlign: "center", border: `1px solid ${L.hairline}`, color: "#fff", fontWeight: 800, fontSize: 13, textDecoration: "none" }}>Open Vercel Web Analytics ›</a>
    </FullscreenModal>
  );
}
