"use client";
// app/planner/components/issues/IssuesModal.tsx
//
// The reports list for whoever works them: ProTankr (every company, app problems and blocking reports first, field problems
// once they've waited) or a company admin (their company's own). Tap one to read what the app captured and to change its
// status. Fixing one tells the reporter. Presentational data comes from useTicketQueue; writes go through /api/issues/update.

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useDashLook } from "@/app/planner/home/dashLook";
import { supabase } from "@/lib/supabase/client";
import { ageText } from "@/lib/desk/desk";
import { OPEN, SEVERITY_LABEL, STATUS_LABEL, TYPE_LABEL, queueOrder, reachesOwnerQueue, type TicketRow, type TicketStatus } from "@/lib/issues/issues";
import { useTicketQueue } from "@/lib/issues/client";

export const useIssueEscalateHours = () => {
  const [h, setH] = useState(12);
  useEffect(() => { void supabase.from("platform_settings").select("value").eq("key", "issues").maybeSingle().then((r) => { const n = Number((r.data?.value as any)?.escalate_hours); if (n > 0) setH(n); }); }, []);
  return h;
};

/** The numbers the dashboards show: what is open, and how many are blocking. */
export function useIssueCounts(o: { all: boolean; companyId: string | null; enabled: boolean }) {
  const q = useTicketQueue(o);
  const hours = useIssueEscalateHours();
  const now = Date.now();
  const open = q.rows.filter((t) => (o.all ? reachesOwnerQueue(t, now, hours) : OPEN.includes(t.status)));
  return { ...q, hours, open: queueOrder(open), blocking: open.filter((t) => t.severity === "blocking").length };
}

export function IssuesModal({ open, onClose, all, companyId, rows, hours, refresh, names, companies }: {
  open: boolean; onClose: () => void; all: boolean; companyId: string | null; rows: TicketRow[]; hours: number; refresh: () => void;
  names: Map<string, string>; companies?: Map<string, string>;
}) {
  const L = useDashLook();
  const [pick, setPick] = useState<TicketRow | null>(null);
  const [showAll, setShowAll] = useState(false);
  const now = Date.now();
  const list = useMemo(() => {
    const base = showAll ? rows : rows.filter((t) => (all ? reachesOwnerQueue(t, now, hours) : OPEN.includes(t.status)));
    return queueOrder(base);
  }, [rows, showAll, all, hours, now]);
  return (
    <>
      <FullscreenModal open={open && !pick} title="Problems" onClose={onClose} footer={null}>
        <button type="button" onClick={() => setShowAll((x) => !x)} className="dash-press" style={{ ...L.secondary, padding: "8px 12px", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer", marginBottom: 10 }}>
          {showAll ? "Showing everything" : all ? `Open, with field problems after ${hours}h` : "Open only"} · tap to change
        </button>
        {list.length === 0 && <div style={{ fontSize: 14, color: L.muted }}>Nothing here.</div>}
        {list.map((t) => <Row key={t.ticket_id} t={t} names={names} companies={all ? companies : undefined} onClick={() => setPick(t)} />)}
      </FullscreenModal>
      <Detail t={pick} names={names} companies={companies} onClose={() => setPick(null)} onChanged={() => { setPick(null); refresh(); }} />
    </>
  );
}

const sevColor = (s: TicketRow["severity"]) => (s === "blocking" ? "#f87171" : s === "problem" ? "#fbbf24" : "rgba(255,255,255,0.5)");

export function Row({ t, names, companies, onClick }: { t: TicketRow; names: Map<string, string>; companies?: Map<string, string>; onClick: () => void }) {
  const L = useDashLook();
  return (
    <button type="button" className="dash-press" onClick={onClick}
      style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "12px 14px", marginBottom: 6, border: `1px solid ${t.severity === "blocking" ? "rgba(248,113,113,0.6)" : L.hairline}`, background: t.severity === "blocking" ? "rgba(248,113,113,0.08)" : "rgba(255,255,255,0.04)", color: "#fff", textAlign: "left", cursor: "pointer", borderRadius: 2 }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 800, fontSize: 14 }}>{t.category} <span style={{ color: sevColor(t.severity), fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase" }}>{SEVERITY_LABEL[t.severity]}</span></span>
        <span style={{ display: "block", fontSize: 12, color: L.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {names.get(t.reporter_id) ?? "Driver"}{companies && t.company_id ? ` · ${companies.get(t.company_id) ?? ""}` : ""}{t.body ? ` · ${t.body}` : ""}
        </span>
      </span>
      <span style={{ fontSize: 12, color: L.muted, textAlign: "right" }}>{STATUS_LABEL[t.status]}<br />{ageText(t.created_at, Date.now())}</span>
    </button>
  );
}

function Detail({ t, names, companies, onClose, onChanged }: { t: TicketRow | null; names: Map<string, string>; companies?: Map<string, string>; onClose: () => void; onChanged: () => void }) {
  const L = useDashLook();
  const [note, setNote] = useState(""), [version, setVersion] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    setNote(t?.resolution_note ?? ""); setVersion((t?.context as any)?.version ?? ""); setErr(null); setUrls([]);
    if (!t?.attachments?.length) return;
    let off = false;
    void Promise.all(t.attachments.map(async (a) => (await supabase.storage.from("tickets").createSignedUrl(a.path, 3600)).data?.signedUrl ?? "")).then((u) => { if (!off) setUrls(u.filter(Boolean)); });
    return () => { off = true; };
  }, [t?.ticket_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = async (status: TicketStatus) => {
    if (!t) return;
    setBusy(true); setErr(null);
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const r = await fetch("/api/issues/update", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ id: t.ticket_id, status, note, version, assignToMe: status === "in_progress" }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Couldn't save.");
      onChanged();
    } catch (e: any) { setErr(e?.message ?? "Couldn't save."); } finally { setBusy(false); }
  };
  const ctx: any = t?.context ?? {};
  const btn = (primary?: boolean): React.CSSProperties => ({ flex: 1, minWidth: 110, padding: "11px 8px", fontSize: 13, fontWeight: 800, cursor: "pointer", borderRadius: 2, border: primary ? "none" : `1px solid ${L.hairline}`, background: primary ? "#fff" : "rgba(255,255,255,0.06)", color: primary ? "#000" : "#fff" });
  return (
    <FullscreenModal open={!!t} title={t?.category ?? ""} onClose={onClose} footer={null}>
      {t && (
        <div>
          <div style={{ fontSize: 13, color: L.muted, marginBottom: 8 }}>
            {names.get(t.reporter_id) ?? "Driver"}{t.company_id && companies?.get(t.company_id) ? ` · ${companies.get(t.company_id)}` : ""}{t.reporter_role ? ` · ${t.reporter_role}` : ""} · {TYPE_LABEL[t.type]} · <span style={{ color: sevColor(t.severity) }}>{SEVERITY_LABEL[t.severity]}</span> · {new Date(t.created_at).toLocaleString("en-US", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}
          </div>
          <div style={{ fontSize: 16, whiteSpace: "pre-wrap", marginBottom: 12 }}>{t.body || <span style={{ color: L.muted }}>No note.</span>}</div>
          {urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Attachment" style={{ maxWidth: "100%", maxHeight: 260, display: "block", marginBottom: 8, border: `1px solid ${L.hairline}` }} /></a>)}
          <div style={{ ...L.secondary, padding: 12, marginBottom: 12, fontSize: 12, color: L.muted, lineHeight: 1.6 }}>
            <div>Screen {ctx.path ?? "?"} · version {ctx.version ?? "dev"} · {ctx.online === false ? "offline" : "online"} · {ctx.standalone ? "installed app" : "browser"}</div>
            {ctx.trip && <div>Trip {JSON.stringify(ctx.trip).slice(0, 160)}</div>}
            {Array.isArray(ctx.errors) && ctx.errors.length > 0 && <div style={{ color: "#fb923c" }}>Errors: {ctx.errors.join(" · ")}</div>}
            {Array.isArray(ctx.actions) && ctx.actions.length > 0 && <div style={{ marginTop: 6 }}>Last steps: {ctx.actions.slice(-12).join(" › ")}</div>}
            {ctx.userAgent && <div style={{ marginTop: 6 }}>{ctx.userAgent}</div>}
          </div>
          <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="Fixed in version (optional)" style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 15, color: "#fff", background: "rgba(255,255,255,0.05)", border: `1px solid ${L.hairline}`, borderRadius: 2, marginBottom: 8 }} />
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="What the reporter should know (shown to them)" style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 15, color: "#fff", background: "rgba(255,255,255,0.05)", border: `1px solid ${L.hairline}`, borderRadius: 2, resize: "none", fontFamily: "inherit", marginBottom: 10 }} />
          {err && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 8 }}>{err}</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {t.status !== "triaged" && <button type="button" disabled={busy} onClick={() => void set("triaged")} style={btn()}>Seen</button>}
            {t.status !== "in_progress" && <button type="button" disabled={busy} onClick={() => void set("in_progress")} style={btn()}>Working on it</button>}
            <button type="button" disabled={busy} onClick={() => void set("resolved")} aria-busy={busy} style={btn(true)}>Fixed</button>
            <button type="button" disabled={busy} onClick={() => void set("wont_fix")} style={btn()}>Close, won't fix</button>
            {!OPEN.includes(t.status) && <button type="button" disabled={busy} onClick={() => void set("new")} style={btn()}>Reopen</button>}
          </div>
        </div>
      )}
    </FullscreenModal>
  );
}

/** Display names for the people who sent these reports. */
export function useReporterNames(rows: TicketRow[]): Map<string, string> {
  const ids = [...new Set(rows.map((r) => r.reporter_id))].slice(0, 200).sort();
  const q = useQuery({
    queryKey: ["tickets", "names", ids.join(",")], enabled: ids.length > 0, staleTime: 10 * 60_000, retry: 0,
    queryFn: async () => {
      const m = new Map<string, string>();
      const { data } = await supabase.rpc("get_display_names_full", { p_user_ids: ids });
      for (const r of (data ?? []) as any[]) if (r.user_id) m.set(String(r.user_id), String(r.display_name ?? "").trim() || "Driver");
      return m;
    },
  });
  return q.data ?? new Map();
}
