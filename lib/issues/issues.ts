// lib/issues/issues.ts
//
// Problem reports (support tickets), the rules only: the categories a driver picks from, what a report carries,
// which reports reach the ProTankr queue and in what order, and the offline queue's bookkeeping.
// Pure: no Supabase, no React, no clock.

export type TicketType = "app" | "field";
export type Severity = "blocking" | "problem" | "idea";
export type TicketStatus = "new" | "triaged" | "in_progress" | "resolved" | "wont_fix";

export const CATEGORIES: Record<TicketType, string[]> = {
  app: ["Screen crashed or froze", "Numbers look wrong", "Won't save or send", "Sign-in or access", "Equipment or Geotab", "Other"],
  field: ["Terminal info is wrong", "Site closed or blocked", "Equipment problem", "Order or dispatch problem", "Other"],
};
export const TYPE_LABEL: Record<TicketType, string> = { app: "The app", field: "Something in the field" };
export const SEVERITY_LABEL: Record<Severity, string> = { blocking: "I'm stuck right now", problem: "Something's wrong", idea: "Idea" };
export const STATUS_LABEL: Record<TicketStatus, string> = { new: "New", triaged: "Seen", in_progress: "Being fixed", resolved: "Fixed", wont_fix: "Closed" };
export const OPEN: TicketStatus[] = ["new", "triaged", "in_progress"];

export type TicketContext = {
  version: string | null; path: string | null; online: boolean | null; userAgent: string | null; standalone: boolean | null;
  effectiveUserId: string | null; trip: Record<string, unknown> | null; actions: string[]; errors: string[];
};
export type TicketInput = {
  reporterId: string; companyId: string | null; role: string | null; type: TicketType; category: string; severity: Severity;
  body: string; context: Partial<TicketContext>; attachments?: { path: string; name: string; type: string; size: number }[]; errorId?: string | null;
};
export type TicketRow = {
  ticket_id: string; created_at: string; reporter_id: string; company_id: string | null; reporter_role: string | null; type: TicketType; category: string;
  severity: Severity; status: TicketStatus; body: string; context: Partial<TicketContext>; attachments: { path: string; name: string; type: string; size: number }[];
  error_id: string | null; assignee_id: string | null; triaged_at: string | null; resolved_at: string | null; resolved_in_version: string | null; resolution_note: string | null;
};

const MAX_BODY = 1000, MAX_ACTIONS = 25, MAX_ERRORS = 5, MAX_CONTEXT_CHARS = 6000;

/** A row safe to insert: bounded text, a bounded trail, a category that exists for the type. */
export function buildTicket(i: TicketInput) {
  const category = CATEGORIES[i.type].includes(i.category) ? i.category : "Other";
  let context: Record<string, unknown> = { ...i.context, actions: (i.context.actions ?? []).slice(-MAX_ACTIONS), errors: (i.context.errors ?? []).slice(-MAX_ERRORS).map((e) => String(e).slice(0, 300)) };
  try { if (JSON.stringify(context).length > MAX_CONTEXT_CHARS) context = { ...context, trip: null, actions: (i.context.actions ?? []).slice(-8), truncated: true }; } catch { context = { unserialisable: true }; }
  return {
    reporter_id: i.reporterId, company_id: i.companyId, reporter_role: i.role, type: i.type, category, severity: i.severity,
    body: i.body.replace(/\s+/g, " ").trim().slice(0, MAX_BODY), context, attachments: (i.attachments ?? []).slice(0, 3), error_id: i.errorId ?? null,
  };
}

/** True once there is enough to send: a note, or a photo, or the problem is blocking (context alone tells the story). */
export const canSubmit = (i: { body: string; severity: Severity | null; attachments?: unknown[] }) =>
  i.severity != null && (i.body.trim().length > 0 || (i.attachments?.length ?? 0) > 0 || i.severity === "blocking");

/**
 * What the ProTankr queue shows. App problems and blocking reports always. A field problem belongs to the company's own
 * admins first, so it only reaches ProTankr once it has sat unseen for escalateHours.
 */
export function reachesOwnerQueue(t: Pick<TicketRow, "type" | "severity" | "status" | "created_at">, nowMs: number, escalateHours: number): boolean {
  if (!OPEN.includes(t.status)) return false;
  if (t.type === "app" || t.severity === "blocking") return true;
  return t.status === "new" && nowMs - Date.parse(t.created_at) >= escalateHours * 3_600_000;
}

const SEV_RANK: Record<Severity, number> = { blocking: 0, problem: 1, idea: 2 };
const STATUS_RANK: Record<TicketStatus, number> = { new: 0, triaged: 1, in_progress: 2, resolved: 3, wont_fix: 3 };
/** Blocking first, then new before seen before in progress, then oldest first. */
export function queueOrder<T extends Pick<TicketRow, "severity" | "status" | "created_at">>(rows: T[]): T[] {
  return [...rows].sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || STATUS_RANK[a.status] - STATUS_RANK[b.status] || Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** A reporter's own list, newest first, with fixed ones last. */
export function myOrder<T extends Pick<TicketRow, "status" | "created_at">>(rows: T[]): T[] {
  const open = (r: T) => (OPEN.includes(r.status) ? 0 : 1);
  return [...rows].sort((a, b) => open(a) - open(b) || Date.parse(b.created_at) - Date.parse(a.created_at));
}

// ── The trail: the last few things a person did, kept so a report can say how they got there ─────────────────
export function pushTrail(trail: string[], entry: string, max = MAX_ACTIONS): string[] {
  const e = entry.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!e || trail[trail.length - 1] === e) return trail;
  return [...trail, e].slice(-max);
}

// ── Offline queue bookkeeping ────────────────────────────────────────────────────────────────────────────────
export type Queued = { id: string; row: ReturnType<typeof buildTicket>; at: number; tries: number };
export const MAX_QUEUE = 20;
export function enqueue(q: Queued[], item: Queued): Queued[] { return [...q.filter((x) => x.id !== item.id), item].slice(-MAX_QUEUE); }
export function dequeue(q: Queued[], id: string): Queued[] { return q.filter((x) => x.id !== id); }
/** A report that has failed this many times for a reason that isn't "no signal" is dropped rather than retried forever. */
export const MAX_TRIES = 8;
