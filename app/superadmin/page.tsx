"use client";
// app/superadmin/page.tsx  ("ProTankr Dashboard")
//
// Internal ProTankr-operator console (super-admin only). One screen to:
//   - see fleet-wide stats
//   - pick a company (dropdown, not a nav clutter) and operate as it
//     (open its Planner / Company Admin) or manage it (rename, Solo/Fleet)
//   - invite users to the selected company, or invite a brand-new solo driver
//   - a couple of not-yet-wired placeholders for future operator tools
//
// Writes to companies still go through super_admin_update_company (companies
// has no client-write RLS). Layout is intentionally single-column/wrapping so
// it fits a phone with no horizontal run-off.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ConnectedDashHeader, ConnectedDashFooter, useSharedToolItems } from "@/app/planner/components/dash/ConnectedDash";
import { DashboardShell } from "@/app/planner/components/dash/DashboardShell";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import type { ToolItem } from "@/app/planner/home/DashboardChrome";
import { useQuery } from "@tanstack/react-query";
import { buildNeeds, isDue, money, trafficSummary, weightedCents, type Need } from "@/lib/platform/crm";
import { useCrm, useHealth, useMrr, useTraffic } from "@/lib/platform/usePlatform";
import { PipelineModal } from "./PipelineModal";
import { TasksModal } from "./TasksModal";
import { PilotModal } from "./PilotModal";
import PetitionModal from "./PetitionModal";
import { TrafficModal } from "./TrafficModal";
import { HealthModal } from "./HealthModal";
import { IssuesModal, Row as IssueRow, useIssueCounts, useReporterNames } from "@/app/planner/components/issues/IssuesModal";
import { DashStyles } from "@/app/planner/home/dashLook";
import SuperDeskModal from "./SuperDeskModal";
import { useOpenSquawkListener } from "@/app/planner/components/squawk/SquawkBanner";
import { StatsList, type StatKind } from "./StatsList";
import SuperSquawkModal, { useSupportInbox } from "./SuperSquawkModal";
import { SUPPORT_NAME } from "@/lib/squawk/squawk";
import { supabase } from "@/lib/supabase/client";
import { CustomSelect } from "@/lib/ui/CustomSelect";
import { TRAINING_CAMPAIGN_KEY, readCampaignEnabled } from "@/lib/platformSettings";
import { QuikQSettingsCard } from "./QuikQSettingsCard";
import { DEFAULT_STALE_API_DAYS } from "@/lib/config/plannerSafety";

type CompanyRow = {
  company_id: string;
  company_name: string;
  is_solo: boolean;
  owner_user_id: string | null;
  created_at: string;
  memberCount: number;
  ownerName: string | null;
};

const INVITE_ROLES = [
  { value: "driver", label: "Driver" },
  { value: "lead", label: "Lead Driver" },
  { value: "dispatch", label: "Dispatch" },
  { value: "admin", label: "Admin" },
];

export default function ProTankrDashPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deskOpen, setDeskOpen] = useState(false);
  const [squawkOpen, setSquawkOpen] = useState(false);
  const [statKind, setStatKind] = useState<StatKind | null>(null);
  // People, not memberships: one person in two companies is still one person.
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"company" | "solo" | "campaigns" | "hey" | "settings" | null>(null);
  const sharedTools = useSharedToolItems();
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false), [tasksOpen, setTasksOpen] = useState(false), [pilotOpen, setPilotOpen] = useState(false), [petitionOpen, setPetitionOpen] = useState(false), [trafficOpen, setTrafficOpen] = useState(false), [healthOpen, setHealthOpen] = useState(false);
  const [focusAcct, setFocusAcct] = useState<string | null>(null);
  const crm = useCrm(authorized);
  const traffic7 = useTraffic(7, authorized);
  const health = useHealth(authorized);
  const mrr = useMrr(authorized);
  const issues = useIssueCounts({ all: true, companyId: null, enabled: authorized });
  const reporterNames = useReporterNames(issues.rows);
  const deskCount = useQuery({ queryKey: ["platform", "deskCount"], enabled: authorized, staleTime: 60_000, refetchInterval: 120_000, retry: 0,
    queryFn: async () => (await supabase.from("app_errors").select("error_id", { count: "exact", head: true }).is("resolved_at", null)).count ?? 0 });
  const trials = useQuery({ queryKey: ["platform", "trials"], enabled: authorized, staleTime: 5 * 60_000, retry: 0,
    queryFn: async () => ((await supabase.from("company_subscriptions").select("company_id, status").eq("status", "trialing")).data ?? []).map((r: any) => String(r.company_id)) });
  useOpenSquawkListener(() => setSquawkOpen(true));
  useEffect(() => { if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("squawk")) setSquawkOpen(true); }, []);
  const [adminId, setAdminId] = useState("");
  useEffect(() => { void supabase.auth.getUser().then((r) => setAdminId(r.data.user?.id ?? "")); }, []);
  const inbox = useSupportInbox(authorized);

  const [selectedId, setSelectedId] = useState<string>("");
  const [nameDraft, setNameDraft] = useState<string>("");

  // Invite to selected company (fleet)
  const [fEmail, setFEmail] = useState("");
  const [fRole, setFRole] = useState("driver");
  const [fRegion, setFRegion] = useState("");
  const [fRegionOpts, setFRegionOpts] = useState<string[]>([]);
  const [fBusy, setFBusy] = useState(false);
  const [fMsg, setFMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Campaigns (platform-wide switches)
  const [trainingCampaign, setTrainingCampaign] = useState<boolean | null>(null);
  const [campaignErr, setCampaignErr] = useState<string | null>(null);
  useEffect(() => { void readCampaignEnabled(TRAINING_CAMPAIGN_KEY).then(setTrainingCampaign); }, []);
  // Squawk expiry (minutes): only a ProTankr admin can change these (platform_settings is writable by super admins only).
  const [sqCfg, setSqCfg] = useState<{ view_ttl_min: string; unviewed_cap_min: string; feed_age_min: string }>({ view_ttl_min: "60", unviewed_cap_min: "240", feed_age_min: "240" });
  const [sqMsg, setSqMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    void supabase.from("platform_settings").select("value").eq("key", "squawk").maybeSingle().then((r) => {
      const v = (r.data?.value ?? {}) as Record<string, number>;
      setSqCfg({ view_ttl_min: String(v.view_ttl_min ?? 60), unviewed_cap_min: String(v.unviewed_cap_min ?? 240), feed_age_min: String(v.feed_age_min ?? 240) });
    });
  }, []);
  async function saveSquawk() {
    setSqMsg(null);
    const num = (s: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, parseInt(s, 10) || lo));
    const value = { view_ttl_min: num(sqCfg.view_ttl_min, 1, 1440), unviewed_cap_min: num(sqCfg.unviewed_cap_min, 5, 4320), feed_age_min: num(sqCfg.feed_age_min, 5, 4320) };
    const { error: err } = await supabase.from("platform_settings").upsert({ key: "squawk", value, updated_at: new Date().toISOString() });
    setSqMsg(err ? { ok: false, text: err.message } : { ok: true, text: "Saved." });
  }
  // "Hey ProTankr" announcements
  type Ann = { id: string; subject: string; body: string; active: boolean; created_at: string; target_company_ids: string[] | null; target_roles: string[] | null };
  const [anns, setAnns] = useState<Ann[]>([]);
  const [annSubject, setAnnSubject] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annCos, setAnnCos] = useState<string[]>([]);
  const [annRoles, setAnnRoles] = useState<string[]>([]);
  const [annCoOpen, setAnnCoOpen] = useState(false);
  const [annCoQ, setAnnCoQ] = useState("");
  const [annMsg, setAnnMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const loadAnns = useCallback(async () => {
    const r = await supabase.from("admin_announcements").select("id, subject, body, active, created_at, target_company_ids, target_roles").order("created_at", { ascending: false }).limit(15);
    setAnns((r.data ?? []) as Ann[]);
  }, []);
  useEffect(() => { void loadAnns(); }, [loadAnns]);
  async function postAnn() {
    setAnnMsg(null);
    const { data: u } = await supabase.auth.getUser();
    const { error: err } = await supabase.from("admin_announcements").insert({ subject: annSubject.trim(), body: annBody.trim(), created_by: u.user?.id, target_company_ids: annCos.length ? annCos : null, target_roles: annRoles.length ? annRoles : null });
    if (err) { setAnnMsg({ ok: false, text: err.message }); return; }
    setAnnSubject(""); setAnnBody(""); setAnnCos([]); setAnnRoles([]); setAnnCoOpen(false); setAnnMsg({ ok: true, text: "Sent. Everyone sees it within a few minutes." }); void loadAnns();
  }
  async function setAnnActive(id: string, active: boolean) {
    await supabase.from("admin_announcements").update({ active }).eq("id", id);
    void loadAnns();
  }
  async function toggleTrainingCampaign() {
    const next = !(trainingCampaign ?? true);
    setCampaignErr(null);
    const { error: err } = await supabase.from("platform_settings").upsert({ key: TRAINING_CAMPAIGN_KEY, value: { enabled: next }, updated_at: new Date().toISOString() });
    if (err) { setCampaignErr(err.message); return; }
    setTrainingCampaign(next);
  }

  // Invite a new solo driver
  const [sEmail, setSEmail] = useState("");
  const [sPaid, setSPaid] = useState(false);
  const [sBusy, setSBusy] = useState(false);
  const [sMsg, setSMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadCompanies = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [{ data: co, error: coErr }, { data: memberships, error: memErr }, { data: { user } }] = await Promise.all([
        supabase.from("companies").select("company_id, company_name, is_solo, owner_user_id, created_at").order("created_at"),
        supabase.from("user_companies").select("company_id, user_id"),
        supabase.auth.getUser(),
      ]);
      if (coErr) throw coErr;
      if (memErr) throw memErr;

      let active: string | null = null;
      if (user) {
        const { data: s } = await supabase.from("user_settings").select("active_company_id").eq("user_id", user.id).maybeSingle();
        active = (s?.active_company_id as string | null) ?? null;
      }
      setActiveCompanyId(active);

      const counts: Record<string, number> = {};
      setPeopleCount(new Set((memberships ?? []).map((m: any) => String(m.user_id))).size);
      for (const m of memberships ?? []) {
        const cid = String((m as any).company_id);
        counts[cid] = (counts[cid] ?? 0) + 1;
      }
      const ownerIds = Array.from(new Set((co ?? []).map((c: any) => c.owner_user_id).filter(Boolean)));
      let nameMap: Record<string, string> = {};
      if (ownerIds.length) {
        const { data: names } = await supabase.rpc("get_display_names", { p_user_ids: ownerIds });
        for (const row of names ?? []) if ((row as any).user_id) nameMap[String((row as any).user_id)] = (row as any).display_name ?? "Unknown";
      }
      const rows: CompanyRow[] = (co ?? []).map((c: any) => ({
        company_id: String(c.company_id),
        company_name: c.company_name,
        is_solo: Boolean(c.is_solo),
        owner_user_id: c.owner_user_id ?? null,
        created_at: c.created_at,
        memberCount: counts[String(c.company_id)] ?? 0,
        ownerName: c.owner_user_id ? (nameMap[String(c.owner_user_id)] ?? "Unknown") : null,
      }));
      setCompanies(rows);
      setSelectedId((prev) => prev || active || rows[0]?.company_id || "");
    } catch (e: any) {
      setError(e?.message ?? "Failed to load companies.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const { data, error: rpcErr } = await supabase.rpc("is_super_admin");
      if (rpcErr || !data) { setAuthorized(false); setChecking(false); return; }
      setAuthorized(true); setChecking(false);
      await loadCompanies();
    })();
  }, [loadCompanies]);

  const selected = useMemo(() => companies.find((c) => c.company_id === selectedId) ?? null, [companies, selectedId]);
  useEffect(() => { setNameDraft(selected?.company_name ?? ""); setFMsg(null); }, [selectedId, selected?.company_name]);
  useEffect(() => {
    setFRegion(""); setFRegionOpts([]);
    if (!selectedId) return;
    let off = false;
    void supabase.from("equipment_regions").select("name").eq("company_id", selectedId).eq("is_active", true).order("name")
      .then(({ data }) => { if (!off) setFRegionOpts(((data ?? []) as { name: string }[]).map((r) => r.name)); });
    return () => { off = true; };
  }, [selectedId]);

  const stats = useMemo(() => ({
    companies: companies.length,
    members: peopleCount ?? companies.reduce((s, c) => s + c.memberCount, 0),
    solo: companies.filter((c) => c.is_solo).length,
    fleet: companies.filter((c) => !c.is_solo).length,
  }), [companies]);

  async function updateCompany(next: Partial<Pick<CompanyRow, "company_name" | "is_solo">>) {
    if (!selected) return;
    setBusy(true); setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc("super_admin_update_company", {
        p_company_id: selected.company_id,
        p_company_name: next.company_name ?? selected.company_name,
        p_is_solo: next.is_solo ?? selected.is_solo,
      });
      if (rpcErr) throw rpcErr;
      await loadCompanies();
    } catch (e: any) {
      setError(e?.message ?? "Failed to update company.");
    } finally {
      setBusy(false);
    }
  }

  async function useCompanyAs(dest: string) {
    if (!selected) return;
    setBusy(true); setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc("set_active_company", { p_company_id: selected.company_id });
      if (rpcErr) throw rpcErr;
      window.location.href = dest; // hard nav so all shell state reloads for the new company
    } catch (e: any) {
      setError(e?.message ?? "Couldn't switch to this company (are you a member?).");
      setBusy(false);
    }
  }

  async function sendFleetInvite() {
    if (!selected) return;
    const email = fEmail.trim();
    if (!email) { setFMsg({ ok: false, text: "Enter an email." }); return; }
    setFBusy(true); setFMsg(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/admin/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ email, companyId: selected.company_id, role: fRole, region: fRegion.trim() || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? `Failed (${res.status}).`);
      setFMsg({ ok: true, text: `Invited ${email} to ${selected.company_name} as ${fRole}.` });
      setFEmail(""); setFRegion("");
    } catch (e: any) {
      setFMsg({ ok: false, text: e?.message ?? "Invite failed." });
    } finally { setFBusy(false); }
  }

  async function sendSoloInvite() {
    const email = sEmail.trim();
    if (!email) { setSMsg({ ok: false, text: "Enter an email." }); return; }
    setSBusy(true); setSMsg(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/superadmin/invite-solo", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ email, comped: !sPaid }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? `Failed (${res.status}).`);
      setSMsg({ ok: true, text: `Invited ${email} as a solo driver (${sPaid ? "Paid — trial" : "Free — comped"}).` });
      setSEmail("");
      await loadCompanies();
    } catch (e: any) {
      setSMsg({ ok: false, text: e?.message ?? "Invite failed." });
    } finally { setSBusy(false); }
  }

  // ── styles ──
  const base: React.CSSProperties = {
    minHeight: "100dvh", background: "#111111", color: "rgba(255,255,255,0.9)",
    fontFamily: "var(--font-outfit), Outfit, -apple-system, sans-serif",
    padding: "20px 16px 60px", boxSizing: "border-box",
  };
  const shell: React.CSSProperties = { maxWidth: 640, margin: "0 auto", width: "100%" };
  const card: React.CSSProperties = { borderRadius: 2, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.04)", padding: 16, marginBottom: 14 };
  const cardTitle: React.CSSProperties = { fontSize: 15, fontWeight: 900, marginBottom: 4 };
  const cardSub: React.CSSProperties = { fontSize: 12, color: "rgba(255,255,255,0.45)", marginBottom: 12 };
  const input: React.CSSProperties = { flex: "1 1 200px", minWidth: 0, padding: "10px 12px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 14, outline: "none", boxSizing: "border-box" };
  const primaryBtn: React.CSSProperties = { padding: "10px 16px", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontSize: 14, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" };
  const ghostBtn: React.CSSProperties = { padding: "10px 14px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
  const selectBtn: React.CSSProperties = { width: "100%", padding: "11px 12px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 14, fontWeight: 700, textAlign: "left" };

  if (checking) return <div style={base}>Checking access…</div>;

  if (!authorized) {
    return (
      <div style={base}><div style={shell}>
        <DashStyles />
        <div style={{ marginBottom: 20 }}><ConnectedDashHeader current="protankr" line="Not authorized" /></div>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>Not authorized</div>
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginBottom: 16 }}>This tool is restricted to ProTankr super admins.</div>
        <button type="button" onClick={() => router.push("/planner")} style={ghostBtn}>Back to Planner</button>
      </div></div>
    );
  }

  const msgLine = (m: { ok: boolean; text: string } | null) =>
    m ? <div style={{ marginTop: 10, fontSize: 13, color: m.ok ? "#4ade80" : "#f87171" }}>{m.text}</div> : null;

  const openDesk = deskCount.data ?? 0;
  const supportThreads = inbox.threads.filter((t) => t.unread > 0);
  const companyNames = new Map(companies.map((c) => [c.company_id, c.company_name] as [string, string]));
  const trialIds = new Set(trials.data ?? []);
  const needList = buildNeeds({
    nowMs: Date.now(), deskOpen: openDesk, accounts: crm.accounts, tasks: crm.tasks,
    tickets: issues.open.map((t) => ({ id: t.ticket_id, severity: t.severity, category: t.category, who: `${reporterNames.get(t.reporter_id) ?? "Driver"}${t.company_id && companyNames.get(t.company_id) ? ` · ${companyNames.get(t.company_id)}` : ""}`, at: t.created_at })),
    support: supportThreads.map((t) => ({ id: t.user_id, name: t.user_name, last: t.last_body, unread: t.unread, at: t.last_at })),
  });
  const needHandlers = (n: Need) => {
    if (n.key.startsWith("t:")) setIssuesOpen(true);
    else if (n.key.startsWith("s:")) setSquawkOpen(true);
    else if (n.key.startsWith("l:") || n.key.startsWith("a:")) { setFocusAcct(n.key.slice(2)); setPipelineOpen(true); }
    else if (n.key.startsWith("k:")) setTasksOpen(true);
    else setDeskOpen(true);
  };
  const weekly = trafficSummary(traffic7);
  const errors24 = Object.values(health?.errors_24h ?? {}).reduce((x, y) => x + Number(y), 0);
  const chipsA = [
    { label: "Needs you", value: loading ? "—" : String(needList.length), color: needList.some((n) => n.kind === "blocking") ? "#f87171" : needList.length ? "#fb923c" : undefined, onClick: () => document.getElementById("platform-needs")?.scrollIntoView({ behavior: "smooth", block: "start" }) },
    { label: "Problems", value: String(issues.open.length), color: issues.blocking ? "#f87171" : issues.open.length ? "#fbbf24" : undefined, onClick: () => setIssuesOpen(true) },
    { label: SUPPORT_NAME, value: String(inbox.unread), color: inbox.unread ? "#60a5fa" : undefined, onClick: () => setSquawkOpen(true) },
    { label: "Active 24h", value: health ? String(health.active_24h) : "—", onClick: () => setHealthOpen(true) },
  ];
  const chipsB = [
    { label: "Visitors 7d", value: String(weekly.visitors), onClick: () => setTrafficOpen(true) },
    { label: "Pipeline", value: money(weightedCents(crm.accounts)), onClick: () => { setFocusAcct(null); setPipelineOpen(true); } },
    { label: "MRR", value: money(mrr), onClick: () => setSheet("company") },
    { label: "Errors 24h", value: health ? String(errors24) : "—", color: errors24 ? "#fb923c" : undefined, onClick: () => setHealthOpen(true) },
  ];
  const openTasks = crm.tasks.filter((t) => isDue(t, Date.now())).length;
  const tools: ToolItem[] = [
    { icon: "terminal", label: "Companies", sub: `${stats.companies} · ${stats.members} people`, onClick: () => setSheet("company") },
    { icon: "alert", label: "Problems", sub: issues.open.length ? `${issues.open.length} open` : null, subColor: issues.blocking ? "#f87171" : issues.open.length ? "#fbbf24" : undefined, onClick: () => setIssuesOpen(true) },
    { icon: "route", label: "Pipeline", sub: money(weightedCents(crm.accounts)), onClick: () => { setFocusAcct(null); setPipelineOpen(true); } },
    { icon: "plan", label: "Tasks", sub: openTasks ? `${openTasks} due` : null, subColor: openTasks ? "#fbbf24" : undefined, onClick: () => setTasksOpen(true) },
    { icon: "chart", label: "Traffic", sub: `${weekly.visitors} this week`, onClick: () => setTrafficOpen(true) },
    { icon: "lock", label: "Health", sub: "Builds, jobs, audit", onClick: () => setHealthOpen(true) },
    { icon: "radio", label: "Squawk", sub: inbox.unread ? `${inbox.unread} new` : SUPPORT_NAME, subColor: inbox.unread ? "#60a5fa" : undefined, onClick: () => setSquawkOpen(true) },
    { icon: "locate", label: "Desk", sub: openDesk ? `${openDesk} open` : null, subColor: openDesk ? "#fb923c" : undefined, onClick: () => setDeskOpen(true) },
    { icon: "people", label: "Driver pilot", sub: "Roster, link, report", onClick: () => setPilotOpen(true) },
    { icon: "people", label: "Petition", sub: "Signatures, print, CSV", onClick: () => setPetitionOpen(true) },
    { icon: "people", label: "Invite driver", sub: "Solo, free or paid", onClick: () => setSheet("solo") },
    { icon: "store", label: "Trials", sub: trialIds.size ? `${trialIds.size} now` : null, subColor: trialIds.size ? "#fbbf24" : undefined, onClick: () => setStatKind("trials") },
    { icon: "route", label: "Hey ProTankr", sub: "Announcements", onClick: () => setSheet("hey") },
    { icon: "plan", label: "Campaigns", onClick: () => setSheet("campaigns") },
    { icon: "lock", label: "Settings", sub: "Expiry, QuikQ, safety", onClick: () => setSheet("settings") },
    ...sharedTools,
  ];
  const sheetTitle: Record<string, string> = { company: "Companies", solo: "Invite a solo driver", campaigns: "Campaigns", hey: "Hey ProTankr", settings: "Settings" };
  const sheetBody = (k: typeof sheet) => {
    if (k === "company") return <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 14 }}>
        {([["Companies", stats.companies, "companies"], ["Members", stats.members, "members"], ["Solo", stats.solo, "solo"], ["Fleet", stats.fleet, "fleet"]] as const).map(([l, n, k2]) => (
          <button key={l} type="button" className="dash-press" onClick={() => setStatKind(k2 as StatKind)} style={{ border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.04)", color: "#fff", padding: "10px 6px", cursor: "pointer", borderRadius: 2 }}>
            <div style={{ fontSize: 20, fontWeight: 900 }}>{n}</div><div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase" }}>{l}</div>
          </button>
        ))}
      </div>
      <div style={{ ...card, padding: "10px 14px" }}><span style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>Subscription revenue (active, not comped) </span><b style={{ fontSize: 18 }}>{money(mrr)}</b><span style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}> / month</span></div>
      {/* Company picker + manage */}
      <div style={card}>
        <div style={cardTitle}>Company</div>
        <div style={cardSub}>Pick a company to operate as or manage.</div>

        <CustomSelect
          value={selectedId}
          onChange={setSelectedId}
          options={companies.map((c) => ({ value: c.company_id, label: `${c.company_name}${c.is_solo ? " · Solo" : " · Fleet"}${c.company_id === activeCompanyId ? " · (current)" : ""}` }))}
          buttonStyle={selectBtn}
        />

        {selected && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>Name</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} style={input} />
              <button style={ghostBtn} disabled={busy || !nameDraft.trim() || nameDraft.trim() === selected.company_name}
                onClick={() => updateCompany({ company_name: nameDraft.trim() })}>Save</button>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 14 }}>
              <span>Owner: <b style={{ color: "#fff" }}>{selected.ownerName ?? "—"}</b></span>
              <span>{selected.memberCount} member{selected.memberCount !== 1 ? "s" : ""}</span>
              <span>Created {new Date(selected.created_at).toLocaleDateString()}</span>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button style={primaryBtn} disabled={busy} onClick={() => useCompanyAs("/planner")}>Open Planner as this</button>
              <button style={ghostBtn} disabled={busy} onClick={() => useCompanyAs("/admin")}>Company Admin</button>
              <button aria-busy={!!(busy)} style={ghostBtn} disabled={busy}
                onClick={() => updateCompany({ is_solo: !selected.is_solo })}
                title="Toggle Solo/Fleet">
                {busy ? "…" : selected.is_solo ? "Make Fleet" : "Make Solo"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Invite to selected company — Fleet only. A Solo company is one
          driver by definition; adding a teammate means converting it to
          Fleet first (an explicit, operator-gated decision until pricing
          exists). Solo companies keep their own "Invite Solo Driver" path
          below, which creates each driver their own separate solo account. */}
      {selected && (
        <div style={card}>
          <div style={cardTitle}>Invite to {selected.company_name}</div>
          {selected.is_solo ? (
            <>
              <div style={cardSub}>This is a <b style={{ color: "#fff" }}>Solo</b> company — one driver, no team. To add teammates it has to become a Fleet company first.</div>
              <button aria-busy={!!(busy)} style={primaryBtn} disabled={busy}
                onClick={() => updateCompany({ is_solo: false })}>
                {busy ? "…" : "Make Fleet, then invite"}
              </button>
            </>
          ) : (
            <>
              <div style={cardSub}>Adds a user to this company and emails them a sign-in link. (You must be an admin of it.)</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <input type="email" value={fEmail} onChange={(e) => setFEmail(e.target.value)} placeholder="user@email.com" autoComplete="email" inputMode="email" style={input}
                  onKeyDown={(e) => { if (e.key === "Enter") sendFleetInvite(); }} />
                <div style={{ width: 150 }}>
                  <CustomSelect value={fRole} onChange={setFRole} options={INVITE_ROLES} buttonStyle={selectBtn} />
                </div>
                <div style={{ width: 170 }}>
                  <CustomSelect value={fRegion} onChange={setFRegion} buttonStyle={selectBtn}
                    options={[{ value: "", label: fRegionOpts.length ? "Region (optional)" : "No regions set up" }, ...fRegionOpts.map((r) => ({ value: r, label: r }))]} />
                </div>
                <button aria-busy={!!(fBusy)} style={primaryBtn} disabled={fBusy} onClick={sendFleetInvite}>{fBusy ? "Sending…" : "Send Invite"}</button>
              </div>
              {msgLine(fMsg)}
            </>
          )}
        </div>
      )}

    </>;
    if (k === "solo") return <>
      {/* Invite Solo Driver */}
      <div style={card}>
        <div style={cardTitle}>Invite Solo Driver</div>
        <div style={cardSub}>Creates the driver their own solo account and emails them a sign-in code + install steps.</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <input type="email" value={sEmail} onChange={(e) => setSEmail(e.target.value)} placeholder="driver@email.com" autoComplete="email" inputMode="email" style={input}
            onKeyDown={(e) => { if (e.key === "Enter") sendSoloInvite(); }} />
          <div style={{ display: "flex", borderRadius: 2, overflow: "hidden", border: "1px solid rgba(255,255,255,0.15)" }}>
            {[{ paid: false, label: "Free" }, { paid: true, label: "Paid" }].map((opt) => {
              const active = sPaid === opt.paid;
              return (
                <button key={opt.label} type="button" onClick={() => setSPaid(opt.paid)}
                  style={{ padding: "10px 16px", border: "none", cursor: "pointer", fontSize: 13, fontWeight: 800,
                    background: active ? (opt.paid ? "rgba(251,191,36,0.16)" : "rgba(74,222,128,0.16)") : "transparent",
                    color: active ? (opt.paid ? "#fbbf24" : "#4ade80") : "rgba(255,255,255,0.55)" }}>
                  {opt.label}
                </button>
              );
            })}
          </div>
          <button aria-busy={!!(sBusy)} style={primaryBtn} disabled={sBusy} onClick={sendSoloInvite}>{sBusy ? "Sending…" : "Send Invite"}</button>
        </div>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginTop: 10 }}>
          {sPaid ? "Paid — starts a trial flagged for billing when checkout is live. Full access today."
                 : "Free — comped, non-expiring access. For testers and people helping with feedback."}
        </div>
        {msgLine(sMsg)}
      </div>

    </>;
    if (k === "campaigns") return <>
      {/* Campaigns */}
      <div style={card}>
        <div style={cardTitle}>Campaigns</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>Terminal training req campaign</div>
            <div style={{ ...cardSub, marginBottom: 0 }}>
              When on, the first driver to load at a terminal nobody has described yet is asked what it requires (training, orientation, letter, loads). Off asks nobody. Terminals already described still show their steps.
            </div>
          </div>
          <button type="button" disabled={trainingCampaign == null} onClick={() => void toggleTrainingCampaign()}
            style={{ flexShrink: 0, padding: "10px 16px", border: "none", borderRadius: 2, cursor: "pointer", fontSize: 13, fontWeight: 800,
              background: trainingCampaign ? "rgba(74,222,128,0.16)" : "rgba(255,255,255,0.08)", color: trainingCampaign ? "#4ade80" : "rgba(255,255,255,0.6)" }}>
            {trainingCampaign == null ? "…" : trainingCampaign ? "ON" : "OFF"}
          </button>
        </div>
        {campaignErr && <div style={{ fontSize: 12, color: "#f87171", marginTop: 8 }}>{campaignErr}</div>}
      </div>

    </>;
    if (k === "hey") return <>
      {/* Hey ProTankr announcements */}
      <div style={card}>
        <div style={cardTitle}>Hey ProTankr</div>
        <div style={cardSub}>A banner for every user. The subject is the banner; tapping it opens the message. It stays on each person's screen until they clear it.</div>
        <input value={annSubject} maxLength={140} onChange={(e) => setAnnSubject(e.target.value)} placeholder="Subject (the banner)"
          style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, color: "#fff", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 2, marginBottom: 8 }} />
        <textarea value={annBody} rows={4} maxLength={4000} onChange={(e) => setAnnBody(e.target.value)} placeholder="Message"
          style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, color: "#fff", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 2, marginBottom: 8, fontFamily: "inherit", resize: "vertical" }} />
        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)", margin: "4px 0 6px" }}>Send to</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {([["driver", "Drivers"], ["lead", "Leads"], ["dispatch", "Dispatch"], ["admin", "Admins"]] as const).map(([k, label]) => {
            const on = annRoles.includes(k);
            return <button key={k} type="button" onClick={() => setAnnRoles((r) => on ? r.filter((x) => x !== k) : [...r, k])}
              style={{ padding: "7px 12px", borderRadius: 2, cursor: "pointer", fontSize: 13, fontWeight: 800, border: "1px solid rgba(255,255,255,0.25)", background: on ? "#fff" : "none", color: on ? "#000" : "#fff" }}>{label}</button>;
          })}
          <span style={{ alignSelf: "center", fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{annRoles.length ? "" : "All roles"}</span>
        </div>
        <button type="button" onClick={() => setAnnCoOpen((o) => !o)}
          style={{ width: "100%", textAlign: "left", padding: "10px 12px", borderRadius: 2, cursor: "pointer", fontSize: 14, fontWeight: 800, border: "1px solid rgba(255,255,255,0.25)", background: "none", color: "#fff", marginBottom: 8 }}>
          {annCos.length ? `${annCos.length} ${annCos.length === 1 ? "company" : "companies"}` : "All companies"} <span style={{ opacity: 0.5 }}>{annCoOpen ? "▴" : "▾"}</span>
        </button>
        {annCoOpen && (
          <div style={{ border: "1px solid rgba(255,255,255,0.15)", marginBottom: 8 }}>
            <input value={annCoQ} onChange={(e) => setAnnCoQ(e.target.value)} placeholder="Search companies"
              style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", fontSize: 16, color: "#fff", background: "rgba(255,255,255,0.06)", border: "none", borderBottom: "1px solid rgba(255,255,255,0.15)" }} />
            <div style={{ maxHeight: 220, overflowY: "auto" }}>
              {annCos.length > 0 && <button type="button" onClick={() => setAnnCos([])} style={{ width: "100%", textAlign: "left", padding: "8px 12px", border: "none", background: "none", color: "#fbbf24", fontSize: 13, cursor: "pointer" }}>Clear selection (send to all companies)</button>}
              {companies.filter((c) => c.company_name.toLowerCase().includes(annCoQ.toLowerCase())).map((c) => {
                const on = annCos.includes(c.company_id);
                return <button key={c.company_id} type="button" onClick={() => setAnnCos((x) => on ? x.filter((i) => i !== c.company_id) : [...x, c.company_id])}
                  style={{ display: "flex", gap: 10, width: "100%", textAlign: "left", padding: "8px 12px", border: "none", background: on ? "rgba(255,255,255,0.1)" : "none", color: "#fff", fontSize: 14, cursor: "pointer" }}>
                  <span style={{ width: 16 }}>{on ? "✓" : ""}</span>{c.company_name}{c.is_solo ? <span style={{ opacity: 0.5 }}> · solo</span> : null}
                </button>;
              })}
            </div>
          </div>
        )}
        <button type="button" disabled={!annSubject.trim()} onClick={() => void postAnn()}
          style={{ padding: "10px 16px", border: "none", borderRadius: 2, cursor: "pointer", fontSize: 13, fontWeight: 800, background: "#fff", color: "#000", opacity: annSubject.trim() ? 1 : 0.5 }}>Send to everyone</button>
        {annMsg && <div style={{ fontSize: 12, color: annMsg.ok ? "#4ade80" : "#f87171", marginTop: 8 }}>{annMsg.text}</div>}
        {anns.length > 0 && <div style={{ marginTop: 14 }}>
          {anns.map((a) => (
            <div key={a.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 0", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
              <div style={{ minWidth: 0, opacity: a.active ? 1 : 0.45 }}>
                <div style={{ fontSize: 14, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.subject}</div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{new Date(a.created_at).toLocaleString()} · {a.target_company_ids?.length ? `${a.target_company_ids.length} co.` : "all companies"} · {a.target_roles?.length ? a.target_roles.join("/") : "all roles"}{a.active ? "" : " · pulled"}</div>
              </div>
              <button type="button" onClick={() => void setAnnActive(a.id, !a.active)}
                style={{ flexShrink: 0, padding: "6px 12px", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 2, cursor: "pointer", fontSize: 12, fontWeight: 800, background: "none", color: "#fff" }}>{a.active ? "Pull" : "Restore"}</button>
            </div>
          ))}
        </div>}
      </div>

    </>;
    if (k === "settings") return <>
      {/* Squawk expiry */}
      <div style={card}>
        <div style={cardTitle}>Squawk expiry</div>
        <div style={cardSub}>Minutes. Messages are filtered out on the server once expired and deleted with their files within about five minutes.</div>
        {([["view_ttl_min", "Gone after it is viewed (per person, and first other reader on a truck or trailer)"], ["unviewed_cap_min", "Gone after posting if nobody has viewed it"], ["feed_age_min", "Feed channels: gone after posting"]] as const).map(([k, label]) => (
          <div key={k} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
            <div style={{ fontSize: 13, minWidth: 0 }}>{label}</div>
            <input inputMode="numeric" value={sqCfg[k]} onChange={(e) => setSqCfg((c) => ({ ...c, [k]: e.target.value.replace(/[^0-9]/g, "") }))}
              style={{ width: 80, textAlign: "right", padding: "8px 10px", fontSize: 16, color: "#fff", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 2 }} />
          </div>
        ))}
        <button type="button" onClick={() => void saveSquawk()} style={{ padding: "10px 16px", border: "none", borderRadius: 2, cursor: "pointer", fontSize: 13, fontWeight: 800, background: "#fff", color: "#000" }}>Save</button>
        {sqMsg && <div style={{ fontSize: 12, color: sqMsg.ok ? "#4ade80" : "#f87171", marginTop: 8 }}>{sqMsg.text}</div>}
      </div>

      <QuikQSettingsCard card={card} cardTitle={cardTitle} cardSub={cardSub} />
      {/* Planner Safety (placeholder) */}
      <div style={card}>
        <div style={cardTitle}>Planner Safety</div>
        <div style={cardSub}>Operator-tunable safety knobs. Not editable yet — placeholder.</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ fontSize: 13 }}>Stale-API threshold</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: 20, fontWeight: 900 }}>{DEFAULT_STALE_API_DAYS}</span>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.45)" }}>days</span>
          </div>
        </div>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 8 }}>Change in <code>lib/config/plannerSafety.ts</code> until editable here.</div>
      </div>

    </>;
    return null;
  };

  return (
    <div style={base}>
      <DashboardShell
        header={<div style={{ marginBottom: 16 }}><ConnectedDashHeader current="protankr" line="All companies" /></div>}
        notice={error ? <div style={{ ...card, background: "rgba(180,40,40,0.16)", borderColor: "rgba(180,40,40,0.32)", fontSize: 13 }}>{error}</div> : undefined}
        chipsA={chipsA} chipsB={chipsB} tools={tools} heroLabel="Needs you"
        hero={(
          <div id="platform-needs">
            {needList.length === 0 && <div style={{ fontSize: 14, color: "rgba(255,255,255,0.5)" }}>Nothing is waiting on you.</div>}
            {needList.slice(0, 12).map((n) => {
              const col = n.kind === "blocking" ? "248,113,113" : n.kind === "support" ? "96,165,250" : n.kind === "desk" || n.kind === "stale" ? "251,146,60" : "255,255,255";
              return (
                <button key={n.key} type="button" className="dash-press" onClick={() => needHandlers(n)}
                  style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "12px 14px", marginBottom: 6, border: `1px solid rgba(${col},${col === "255,255,255" ? 0.14 : 0.55})`, background: `rgba(${col},${col === "255,255,255" ? 0.04 : 0.08})`, color: "#fff", textAlign: "left", cursor: "pointer", borderRadius: 2 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontWeight: 800, fontSize: 14 }}>{n.title}</span>
                    <span style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,0.55)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.sub}</span>
                  </span>
                  <span style={{ color: "rgba(255,255,255,0.5)" }}>›</span>
                </button>
              );
            })}
            {needList.length > 12 && <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>and {needList.length - 12} more, in their tools.</div>}
          </div>
        )}
        footer={<ConnectedDashFooter />}>
        <IssuesModal open={issuesOpen} onClose={() => setIssuesOpen(false)} all companyId={null} rows={issues.rows} hours={issues.hours} refresh={() => void issues.refresh()} names={reporterNames} companies={companyNames} />
        <PipelineModal open={pipelineOpen} onClose={() => { setPipelineOpen(false); setFocusAcct(null); }} crm={crm} focusId={focusAcct} />
        <PilotModal open={pilotOpen} onClose={() => setPilotOpen(false)} />
        <PetitionModal open={petitionOpen} onClose={() => setPetitionOpen(false)} />
        <TasksModal open={tasksOpen} onClose={() => setTasksOpen(false)} crm={crm} />
        <TrafficModal open={trafficOpen} onClose={() => setTrafficOpen(false)} />
        <HealthModal open={healthOpen} onClose={() => setHealthOpen(false)} />
        <SuperDeskModal open={deskOpen} onClose={() => setDeskOpen(false)} />
        <SuperSquawkModal open={squawkOpen} onClose={() => setSquawkOpen(false)} adminId={adminId} companies={companies.map((c) => ({ company_id: c.company_id, company_name: c.company_name }))} />
        <FullscreenModal open={!!sheet} title={sheet ? sheetTitle[sheet] : ""} onClose={() => setSheet(null)} footer={null}>
          {sheetBody(sheet)}
        </FullscreenModal>
        {/* After the sheet, so a list opened from a chip in the sheet is drawn on top of it. */}
        <StatsList kind={statKind} companies={companies} trialIds={trialIds} onClose={() => setStatKind(null)}
          onPick={(id) => { setSelectedId(id); setStatKind(null); setSheet("company"); }} />
      </DashboardShell>
    </div>
  );
}
