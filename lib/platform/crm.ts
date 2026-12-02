// lib/platform/crm.ts
//
// The platform owner's CRM and queue, the rules only: pipeline stages and how much each is worth, what a seat count means
// in monthly revenue, which accounts have gone quiet, and the one "Needs you" list that merges tickets, leads, tasks,
// support threads and Desk errors. Pure: no Supabase, no React, no clock.

export type Stage = "requested" | "contacted" | "deck_sent" | "pilot" | "fleet_trial" | "paying" | "churned";
export const STAGES: Stage[] = ["requested", "contacted", "deck_sent", "pilot", "fleet_trial", "paying", "churned"];
export const STAGE_LABEL: Record<Stage, string> = { requested: "Requested", contacted: "Contacted", deck_sent: "Deck sent", pilot: "Pilot", fleet_trial: "Fleet trial", paying: "Paying", churned: "Churned" };
/** Chance a deal at this stage closes. Rough on purpose; change here. */
export const STAGE_ODDS: Record<Stage, number> = { requested: 0.05, contacted: 0.1, deck_sent: 0.2, pilot: 0.35, fleet_trial: 0.6, paying: 1, churned: 0 };
export const ACTIVITY_TYPES = ["note", "call", "email", "demo", "deck_sent"] as const;
export const STALE_DAYS = 14;

export type Account = { account_id: string; name: string; stage: Stage; source: string | null; sourced_by: string | null; seats: number; mrr_cents: number; notes: string; company_id: string | null; next_action_at: string | null; last_touch_at: string | null; created_at: string };
export type Task = { task_id: string; title: string; due_at: string | null; status: "open" | "done"; account_id: string | null; ticket_id: string | null; created_at: string };

// Pricing: $100 a month covers 1 admin and 4 other seats; each extra other seat is $25; each extra admin is priced alone (an estimate here).
export const BASE_CENTS = 10_000, EXTRA_SEAT_CENTS = 2_500, EXTRA_ADMIN_CENTS = 4_500;
export function seatsToCents(adminSeats: number, otherSeats: number): number {
  if (adminSeats <= 0 && otherSeats <= 0) return 0;
  return BASE_CENTS + Math.max(0, otherSeats - 4) * EXTRA_SEAT_CENTS + Math.max(0, adminSeats - 1) * EXTRA_ADMIN_CENTS;
}

/** What an open deal is worth to the forecast: its own figure, or one worked out from its seats. */
export const dealCents = (a: Pick<Account, "mrr_cents" | "seats">) => (a.mrr_cents > 0 ? a.mrr_cents : a.seats > 0 ? seatsToCents(1, Math.max(0, a.seats - 1)) : 0);
/** Weighted pipeline: open deals (not paying, not churned) times the odds of their stage. */
export function weightedCents(accounts: Account[]): number {
  return Math.round(accounts.filter((a) => a.stage !== "paying" && a.stage !== "churned").reduce((s, a) => s + dealCents(a) * STAGE_ODDS[a.stage], 0));
}
/** Current MRR from live subscriptions: active, not comped. */
export function mrrFromSubscriptions(subs: { status: string; comped: boolean | null; paid_admin_seats: number | null; paid_other_seats: number | null }[]): number {
  return subs.filter((s) => s.status === "active" && !s.comped).reduce((n, s) => n + seatsToCents(s.paid_admin_seats ?? 0, s.paid_other_seats ?? 0), 0);
}
export const money = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;

const DAY = 86_400_000;
export const isStale = (a: Account, nowMs: number) => a.stage !== "paying" && a.stage !== "churned" && nowMs - Date.parse(a.last_touch_at ?? a.created_at) > STALE_DAYS * DAY;
export const isDue = (t: Task, nowMs: number) => t.status === "open" && !!t.due_at && Date.parse(t.due_at) <= nowMs + DAY / 2;

// ── The merged "Needs you" list ──────────────────────────────────────────────────────────────────────────
export type NeedKind = "blocking" | "ticket" | "task" | "lead" | "stale" | "support" | "desk";
export type Need = { key: string; kind: NeedKind; title: string; sub: string; rank: number; at: number };
const RANK: Record<NeedKind, number> = { blocking: 0, support: 1, ticket: 2, lead: 3, task: 4, stale: 5, desk: 6 };

export function buildNeeds(i: {
  nowMs: number;
  tickets: { id: string; severity: string; category: string; who: string; at: string }[];
  accounts: Account[]; tasks: Task[];
  support: { id: string; name: string; last: string; unread: number; at: string }[];
  deskOpen: number;
}): Need[] {
  const out: Need[] = [];
  for (const t of i.tickets) out.push({ key: `t:${t.id}`, kind: t.severity === "blocking" ? "blocking" : "ticket", title: t.category, sub: t.who, rank: RANK[t.severity === "blocking" ? "blocking" : "ticket"], at: Date.parse(t.at) });
  for (const s of i.support) out.push({ key: `s:${s.id}`, kind: "support", title: `${s.name} · ${s.unread} new`, sub: s.last, rank: RANK.support, at: Date.parse(s.at) });
  for (const a of i.accounts) {
    if (a.stage === "requested") out.push({ key: `l:${a.account_id}`, kind: "lead", title: `New request · ${a.name}`, sub: a.notes.slice(0, 80), rank: RANK.lead, at: Date.parse(a.created_at) });
    else if (isStale(a, i.nowMs)) out.push({ key: `a:${a.account_id}`, kind: "stale", title: `No contact in ${Math.floor((i.nowMs - Date.parse(a.last_touch_at ?? a.created_at)) / DAY)}d · ${a.name}`, sub: STAGE_LABEL[a.stage], rank: RANK.stale, at: Date.parse(a.last_touch_at ?? a.created_at) });
  }
  for (const t of i.tasks) if (isDue(t, i.nowMs)) out.push({ key: `k:${t.task_id}`, kind: "task", title: t.title, sub: t.due_at && Date.parse(t.due_at) < i.nowMs ? "Overdue" : "Due today", rank: RANK.task, at: Date.parse(t.due_at as string) });
  if (i.deskOpen > 0) out.push({ key: "desk", kind: "desk", title: `Desk · ${i.deskOpen} open`, sub: "Failed sends, stuck phones, Geotab", rank: RANK.desk, at: i.nowMs });
  return out.sort((a, b) => a.rank - b.rank || a.at - b.at);
}

// ── Funnel ───────────────────────────────────────────────────────────────────────────────────────────────
export const FUNNEL_STEPS: { step: string; label: string }[] = [
  { step: "visitors", label: "Visited the site" }, { step: "pricing", label: "Saw pricing" }, { step: "started", label: "Started the request form" },
  { step: "submitted", label: "Sent a request" }, { step: "accounts", label: "Accounts created" }, { step: "first_open", label: "Opened the app" },
  { step: "first_load", label: "Logged a first load" }, { step: "subscribed", label: "Subscribed" },
];
/** Each step with its count and what share of the step above it carried on. */
export function funnelRows(rows: { step: string; n: number | string }[]) {
  const by = new Map(rows.map((r) => [r.step, Number(r.n)]));
  let prev: number | null = null;
  return FUNNEL_STEPS.map((s) => {
    const n = by.get(s.step) ?? 0;
    const pct = prev && prev > 0 ? Math.round((n / prev) * 100) : null;
    prev = n;
    return { ...s, n, pct };
  });
}

// ── Traffic ──────────────────────────────────────────────────────────────────────────────────────────────
export type SiteEvent = { at: string; session_id: string | null; event: string; path: string | null; referrer: string | null; utm: { source?: string } | null };
const host = (r: string | null) => { try { return r ? new URL(r).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
/** Where a visit came from: its utm source, else the site that sent it, else direct. Our own site doesn't count as a source. */
export const sourceOf = (e: Pick<SiteEvent, "referrer" | "utm">) => e.utm?.source || (host(e.referrer) && !/protankr\.com$/.test(host(e.referrer)) ? host(e.referrer) : "direct");
export function trafficSummary(events: SiteEvent[]) {
  const views = events.filter((e) => e.event === "page_view");
  const byDay = new Map<string, { views: number; v: Set<string> }>();
  const pages = new Map<string, number>(), sources = new Map<string, Set<string>>();
  for (const e of views) {
    const day = e.at.slice(0, 10), d = byDay.get(day) ?? { views: 0, v: new Set<string>() };
    d.views++; d.v.add(e.session_id ?? e.at); byDay.set(day, d);
    pages.set(e.path ?? "?", (pages.get(e.path ?? "?") ?? 0) + 1);
    const s = sourceOf(e), set = sources.get(s) ?? new Set<string>(); set.add(e.session_id ?? e.at); sources.set(s, set);
  }
  const top = <T,>(m: Map<string, T>, n: (v: T) => number) => [...m.entries()].map(([k, v]) => ({ k, n: n(v) })).sort((a, b) => b.n - a.n).slice(0, 8);
  return {
    days: [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, d]) => ({ day, views: d.views, visitors: d.v.size })),
    pages: top(pages, (v) => v), sources: top(sources, (s) => s.size),
    visitors: new Set(views.map((e) => e.session_id ?? e.at)).size, views: views.length,
  };
}
