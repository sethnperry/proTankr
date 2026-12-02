"use client";
// app/superadmin/PipelineModal.tsx
//
// The pipeline: every account grouped by stage, what the open deals are worth once weighted by the odds of each stage, and a
// way to add one. Tap an account to work it (AccountSheet).

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useDashLook } from "@/app/planner/home/dashLook";
import { STAGES, STAGE_LABEL, dealCents, isStale, money, weightedCents } from "@/lib/platform/crm";
import type { useCrm } from "@/lib/platform/usePlatform";
import { AccountSheet } from "./AccountSheet";

export function PipelineModal({ open, onClose, crm, focusId }: { open: boolean; onClose: () => void; crm: ReturnType<typeof useCrm>; focusId?: string | null }) {
  const L = useDashLook();
  const [pick, setPick] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [showChurned, setShowChurned] = useState(false);
  const now = Date.now();
  useEffect(() => { if (open && focusId) setPick(focusId); }, [open, focusId]);
  const active = pick;
  const add = async () => {
    if (!name.trim()) return;
    const r = await crm.addAccount(name.trim());
    if (r.error) setErr(r.error); else { setName(""); setPick(r.id); }
  };
  const stages = STAGES.filter((s) => showChurned || s !== "churned");
  return (
    <>
      <FullscreenModal open={open && !active} title="Pipeline" onClose={onClose} footer={null}>
        <div style={{ ...L.secondary, padding: "10px 14px", marginBottom: 12, fontSize: 13 }}>
          Weighted pipeline <b style={{ fontSize: 18 }}>{money(weightedCents(crm.accounts))}</b><span style={{ color: L.muted }}> / month, open deals times the odds of their stage</span>
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} placeholder="Add an account (company name)"
            style={{ flex: 1, minWidth: 0, padding: "10px 12px", fontSize: 15, color: "#fff", background: "rgba(255,255,255,0.05)", border: `1px solid ${L.hairline}`, borderRadius: 2 }} />
          <button type="button" onClick={() => void add()} style={{ padding: "10px 16px", border: "none", background: "#fff", color: "#000", fontWeight: 800, cursor: "pointer", borderRadius: 2 }}>Add</button>
        </div>
        {err && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 8 }}>{err}</div>}
        {stages.map((s) => {
          const rows = crm.accounts.filter((a) => a.stage === s);
          if (!rows.length && s !== "requested") return null;
          return (
            <div key={s} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: L.muted, marginBottom: 6 }}>{STAGE_LABEL[s]} · {rows.length}</div>
              {rows.length === 0 && <div style={{ fontSize: 13, color: L.muted }}>None.</div>}
              {rows.map((a) => (
                <button key={a.account_id} type="button" className="dash-press" onClick={() => setPick(a.account_id)}
                  style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "11px 14px", marginBottom: 6, border: `1px solid ${isStale(a, now) ? "rgba(251,191,36,0.6)" : L.hairline}`, background: "rgba(255,255,255,0.04)", color: "#fff", textAlign: "left", cursor: "pointer", borderRadius: 2 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontWeight: 800, fontSize: 14 }}>{a.name}</span>
                    <span style={{ display: "block", fontSize: 12, color: L.muted }}>{a.seats ? `${a.seats} seats` : "Seats unknown"}{a.sourced_by ? ` · via ${a.sourced_by}` : ""}{isStale(a, now) ? " · gone quiet" : ""}</span>
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 800 }}>{dealCents(a) ? money(dealCents(a)) : "—"}</span>
                </button>
              ))}
            </div>
          );
        })}
        <button type="button" onClick={() => setShowChurned((x) => !x)} style={{ ...L.secondary, padding: "8px 12px", color: L.muted, fontSize: 12, fontWeight: 800, cursor: "pointer" }}>{showChurned ? "Hide churned" : "Show churned"}</button>
      </FullscreenModal>
      <AccountSheet accountId={active} crm={crm} onClose={() => setPick(null)} />
    </>
  );
}
