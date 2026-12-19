"use client";
// app/superadmin/StatsList.tsx
//
// The ProTankr Dashboard's stat chips (Companies, Members, Solo, Fleet), tappable. Each opens one flat list; tapping a
// row picks that company in the dashboard's Company card.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { supabase } from "@/lib/supabase/client";

export type StatCompany = { company_id: string; company_name: string; is_solo: boolean; memberCount: number; ownerName: string | null; created_at: string };
export type StatKind = "companies" | "members" | "solo" | "fleet" | "trials";
type Member = { user_id: string; company_id: string; role: string; name: string };

const TITLES: Record<StatKind, string> = { companies: "Companies", members: "Members", solo: "Solo companies", fleet: "Fleet companies", trials: "Trials" };
const muted = "rgba(255,255,255,0.5)";
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "12px 14px", marginBottom: 6, border: "1px solid rgba(255,255,255,0.14)", background: "rgba(255,255,255,0.04)", color: "#fff", textAlign: "left", cursor: "pointer", borderRadius: 2 };

export function StatsList({ kind, companies, trialIds, onPick, onClose }: { kind: StatKind | null; companies: StatCompany[]; trialIds?: Set<string>; onPick: (companyId: string) => void; onClose: () => void }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (kind !== "members" || members) return;
    void (async () => {
      const { data, error } = await supabase.from("user_companies").select("user_id, company_id, role");
      if (error) { setErr(error.message); return; }
      const rows = (data ?? []) as { user_id: string; company_id: string; role: string }[];
      const ids = [...new Set(rows.map((r) => r.user_id))];
      const names = new Map<string, string>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data: nm } = await supabase.rpc("get_display_names_full", { p_user_ids: ids.slice(i, i + 200) });
        for (const r of (nm ?? []) as any[]) if (r.user_id) names.set(String(r.user_id), String(r.display_name ?? "").trim() || "Unknown");
      }
      setMembers(rows.map((r) => ({ ...r, name: names.get(r.user_id) ?? "Unknown" })).sort((a, b) => a.name.localeCompare(b.name)));
    })();
  }, [kind, members]);
  // One row per person, with every company they belong to.
  const people = React.useMemo(() => {
    if (!members) return null;
    const by = new Map<string, { user_id: string; name: string; memberships: Member[] }>();
    for (const m of members) {
      const p = by.get(m.user_id) ?? { user_id: m.user_id, name: m.name, memberships: [] };
      p.memberships.push(m);
      by.set(m.user_id, p);
    }
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [members]);
  const co = (id: string) => companies.find((c) => c.company_id === id);
  const list = kind === "solo" ? companies.filter((c) => c.is_solo) : kind === "fleet" ? companies.filter((c) => !c.is_solo) : kind === "trials" ? companies.filter((c) => trialIds?.has(c.company_id)) : companies;
  return (
    <FullscreenModal open={!!kind} title={kind ? `${TITLES[kind]}${kind === "members" ? (people ? ` (${people.length})` : "") : ` (${list.length})`}` : ""} onClose={onClose} footer={null}>
      {err && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 8 }}>{err}</div>}
      {kind === "members" ? (
        !people ? <div style={{ color: muted, fontSize: 14 }}>Loading…</div> : people.map((p) => (
          <div key={p.user_id} style={{ ...row, display: "block", cursor: "default" }}>
            <span style={{ display: "block", fontWeight: 800, fontSize: 15, marginBottom: 6 }}>{p.name}</span>
            {p.memberships.map((m) => (
              <button key={m.company_id} type="button" className="dash-press" onClick={() => onPick(m.company_id)}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, width: "100%", padding: "7px 0", background: "none", border: "none", borderTop: "1px solid rgba(255,255,255,0.08)", color: "#fff", cursor: "pointer", textAlign: "left" }}>
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.75)" }}>{co(m.company_id)?.company_name ?? "Company"}{co(m.company_id)?.is_solo ? " · solo" : ""}</span>
                <span style={{ fontSize: 12, color: muted, textTransform: "capitalize" }}>{m.role}</span>
              </button>
            ))}
          </div>
        ))
      ) : (
        list.map((c) => (
          <button key={c.company_id} type="button" className="dash-press" style={row} onClick={() => onPick(c.company_id)}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 800, fontSize: 15 }}>{c.company_name}</span>
              <span style={{ display: "block", fontSize: 12, color: muted }}>{c.ownerName ?? "No owner"} · created {new Date(c.created_at).toLocaleDateString()}</span>
            </span>
            <span style={{ fontSize: 12, color: muted, textAlign: "right" }}>{c.is_solo ? "Solo" : "Fleet"}<br />{c.memberCount} member{c.memberCount === 1 ? "" : "s"}</span>
          </button>
        ))
      )}
    </FullscreenModal>
  );
}
