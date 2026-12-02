"use client";
// lib/issues/client.ts
//
// Sending a problem report from the phone. A report is saved on the phone first and sent when there's signal, so
// "I can't send my report" never happens; sending never throws and never blocks a screen. Also keeps the trail of
// recent taps and screens that a report carries, and reads a reporter's own reports back.

import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { MAX_TRIES, buildTicket, dequeue, enqueue, pushTrail, type Queued, type TicketInput, type TicketRow } from "./issues";

const TRAIL: { actions: string[]; errors: string[]; installed: boolean } = { actions: [], errors: [], installed: false };
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || null;

/** Starts remembering the last screens, taps and errors. Safe to call more than once. */
export function installTrail() {
  if (typeof window === "undefined" || TRAIL.installed) return;
  TRAIL.installed = true;
  const note = (s: string) => { TRAIL.actions = pushTrail(TRAIL.actions, s); };
  note(`open ${location.pathname}`);
  document.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement | null)?.closest?.("button, a, [role=button]") as HTMLElement | null;
    if (!el) return;
    const label = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
    if (label) note(`tap ${label}`);
  }, true);
  const nav = () => note(`screen ${location.pathname}`);
  window.addEventListener("popstate", nav);
  const push = history.pushState.bind(history);
  history.pushState = (...a: Parameters<History["pushState"]>) => { push(...a); nav(); };
  window.addEventListener("error", (e) => { TRAIL.errors = [...TRAIL.errors, String(e.message ?? "error")].slice(-5); });
  window.addEventListener("unhandledrejection", (e) => { TRAIL.errors = [...TRAIL.errors, String((e.reason as any)?.message ?? e.reason ?? "rejection")].slice(-5); });
}

/** What the app knows right now, for a report. */
export function captureContext(extra?: { trip?: Record<string, unknown> | null; effectiveUserId?: string | null }) {
  return {
    version: APP_VERSION, path: typeof location !== "undefined" ? location.pathname : null,
    online: typeof navigator !== "undefined" ? navigator.onLine : null, userAgent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 200) : null,
    standalone: typeof window !== "undefined" ? window.matchMedia?.("(display-mode: standalone)").matches ?? null : null,
    effectiveUserId: extra?.effectiveUserId ?? null, trip: extra?.trip ?? null, actions: [...TRAIL.actions], errors: [...TRAIL.errors],
  };
}

const KEY = (uid: string) => `proTankr:u:${uid}:tickets`;
const read = (uid: string): Queued[] => { try { return JSON.parse(localStorage.getItem(KEY(uid)) ?? "[]"); } catch { return []; } };
const write = (uid: string, q: Queued[]) => { try { localStorage.setItem(KEY(uid), JSON.stringify(q)); } catch { /* storage blocked */ } };

async function sendOne(item: Queued): Promise<"sent" | "retry" | "drop"> {
  try {
    const { data, error } = await supabase.from("support_tickets").insert(item.row).select("ticket_id").single();
    if (error) return item.tries + 1 >= MAX_TRIES || error.code === "42501" || error.code === "23514" ? "drop" : "retry";
    // Blocking reports tell ProTankr by email. Never holds the reporter up.
    if (item.row.severity === "blocking" && data?.ticket_id) {
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token;
        if (token) await fetch("/api/issues/notify", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ id: data.ticket_id }) });
      } catch { /* the report is in; the email is a bonus */ }
    }
    return "sent";
  } catch { return "retry"; }
}

/** Sends everything waiting on this phone. */
export async function flushTickets(uid: string): Promise<number> {
  let q = read(uid), sent = 0;
  for (const item of q) {
    const r = await sendOne(item);
    if (r === "sent") { q = dequeue(q, item.id); sent++; }
    else if (r === "drop") q = dequeue(q, item.id);
    else q = q.map((x) => (x.id === item.id ? { ...x, tries: x.tries + 1 } : x));
  }
  write(uid, q);
  return sent;
}

/** Saves the report on the phone, then tries to send it. Resolves true once it is safely saved. */
export async function submitTicket(input: TicketInput): Promise<boolean> {
  try {
    const row = buildTicket(input);
    const id = crypto.randomUUID();
    write(input.reporterId, enqueue(read(input.reporterId), { id, row, at: Date.now(), tries: 0 }));
    void flushTickets(input.reporterId);
    return true;
  } catch { return false; }
}

/** Retries waiting reports when the phone comes back online and when the app opens. */
export function useTicketFlush(uid: string | null) {
  useEffect(() => {
    if (!uid) return;
    installTrail();
    void flushTickets(uid);
    const h = () => void flushTickets(uid);
    window.addEventListener("online", h);
    return () => window.removeEventListener("online", h);
  }, [uid]);
}

export async function uploadTicketFile(uid: string, f: File): Promise<{ path: string; name: string; type: string; size: number } | null> {
  const safe = f.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
  const path = `${uid}/${crypto.randomUUID()}/${safe}`;
  const up = await supabase.storage.from("tickets").upload(path, f, { contentType: f.type || "application/octet-stream" });
  return up.error ? null : { path, name: f.name, type: f.type, size: f.size };
}

/** The reporter's own reports, newest first. Fails open to an empty list. */
export function useMyTickets(uid: string | null, enabled = true) {
  const q = useQuery({
    queryKey: ["tickets", "mine", uid], enabled: !!uid && enabled, staleTime: 60_000, retry: 0,
    queryFn: async (): Promise<TicketRow[]> => ((await supabase.from("support_tickets").select("*").eq("reporter_id", uid!).order("created_at", { ascending: false }).limit(30)).data ?? []) as TicketRow[],
  });
  return q.data ?? [];
}

/** Open and recent tickets for a scope: one company (admins) or everything (ProTankr). Polls gently. */
export function useTicketQueue(o: { companyId: string | null; all: boolean; enabled: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["tickets", "queue", o.all ? "all" : o.companyId], enabled: o.enabled && (o.all || !!o.companyId), staleTime: 30_000, refetchInterval: 90_000, retry: 0,
    queryFn: async (): Promise<TicketRow[]> => {
      let s = supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(300);
      if (!o.all) s = s.eq("company_id", o.companyId as string);
      return ((await s).data ?? []) as TicketRow[];
    },
  });
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["tickets"] }), [qc]);
  const [err, setErr] = useState<string | null>(null);
  return { rows: q.data ?? [], loading: q.isLoading, refresh, err, setErr };
}
