"use client";
// lib/platform/usePlatform.ts
//
// The platform owner's data: CRM accounts and tasks, the funnel, traffic, health, live MRR and the audit log. Every read
// fails open to an empty list so one broken source never blanks the dashboard. Writes go straight to the tables (only
// ProTankr admins pass row-level security) and leave a line in the audit log.

import type { NewAccount } from "@/lib/accounts/newAccounts";
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { mrrFromSubscriptions, type Account, type SiteEvent, type Stage, type Task } from "./crm";

const q = <T,>(key: unknown[], enabled: boolean, fn: () => Promise<T>, stale = 60_000, poll?: number) =>
  useQuery({ queryKey: ["platform", ...key], enabled, staleTime: stale, refetchInterval: poll, retry: 0, queryFn: fn });

export type Contact = { contact_id: string; account_id: string; name: string; role: string | null; email: string | null; phone: string | null };
export type Activity = { activity_id: string; account_id: string; contact_id: string | null; type: string; summary: string; at: string };
export type AuditRow = { audit_id: number; at: string; actor_id: string | null; action: string; target_type: string | null; target_id: string | null; detail: Record<string, unknown> };

export function useCrm(enabled: boolean) {
  const qc = useQueryClient();
  const accounts = q<Account[]>(["accounts"], enabled, async () => ((await supabase.from("crm_accounts").select("*").order("created_at", { ascending: false }).limit(500)).data ?? []) as Account[], 60_000, 120_000);
  const tasks = q<Task[]>(["tasks"], enabled, async () => ((await supabase.from("crm_tasks").select("*").eq("status", "open").order("due_at", { ascending: true, nullsFirst: false }).limit(300)).data ?? []) as Task[], 60_000, 120_000);
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["platform"] }), [qc]);
  const audit = useCallback(async (action: string, target_type: string, target_id: string, detail: Record<string, unknown> = {}) => {
    try { const { data } = await supabase.auth.getSession(); const uid = data.session?.user.id; if (uid) await supabase.from("audit_log").insert({ actor_id: uid, action, target_type, target_id, detail }); } catch { /* the log is best effort */ }
  }, []);
  const touch = (id: string) => supabase.from("crm_accounts").update({ last_touch_at: new Date().toISOString() }).eq("account_id", id);
  const saveAccount = useCallback(async (id: string, patch: Partial<Account>) => {
    const { error } = await supabase.from("crm_accounts").update(patch).eq("account_id", id);
    if (!error) { await audit("crm.account.update", "crm_account", id, patch as Record<string, unknown>); refresh(); }
    return error?.message ?? null;
  }, [audit, refresh]);
  const addAccount = useCallback(async (name: string, stage: Stage = "contacted") => {
    const { data, error } = await supabase.from("crm_accounts").insert({ name, stage, source: "manual", last_touch_at: new Date().toISOString() }).select("account_id").single();
    if (!error) { await audit("crm.account.create", "crm_account", data.account_id, { name }); refresh(); }
    return error ? { error: error.message, id: null } : { error: null, id: data.account_id as string };
  }, [audit, refresh]);
  const addActivity = useCallback(async (account_id: string, type: string, summary: string, contact_id?: string | null) => {
    const { error } = await supabase.from("crm_activities").insert({ account_id, type, summary, contact_id: contact_id ?? null });
    if (!error) { await touch(account_id); refresh(); }
    return error?.message ?? null;
  }, [refresh]);
  const changeStage = useCallback(async (a: Account, stage: Stage) => {
    const err = await saveAccount(a.account_id, { stage, last_touch_at: new Date().toISOString() });
    if (!err) await addActivity(a.account_id, "stage", `${a.stage} → ${stage}`);
    return err;
  }, [saveAccount, addActivity]);
  const addTask = useCallback(async (title: string, due_at: string | null, account_id: string | null = null) => {
    const { error } = await supabase.from("crm_tasks").insert({ title: title.trim(), due_at, account_id });
    if (!error) refresh();
    return error?.message ?? null;
  }, [refresh]);
  const doneTask = useCallback(async (id: string) => {
    await supabase.from("crm_tasks").update({ status: "done", done_at: new Date().toISOString() }).eq("task_id", id);
    refresh();
  }, [refresh]);
  const addContact = useCallback(async (c: Omit<Contact, "contact_id">) => {
    const { error } = await supabase.from("crm_contacts").insert(c);
    if (!error) refresh();
    return error?.message ?? null;
  }, [refresh]);
  return { accounts: accounts.data ?? [], tasks: tasks.data ?? [], loading: accounts.isLoading, refresh, saveAccount, addAccount, addActivity, changeStage, addTask, doneTask, addContact };
}

export function useAccountDetail(accountId: string | null) {
  const contacts = q<Contact[]>(["contacts", accountId], !!accountId, async () => ((await supabase.from("crm_contacts").select("*").eq("account_id", accountId!).order("created_at")).data ?? []) as Contact[]);
  const acts = q<Activity[]>(["activities", accountId], !!accountId, async () => ((await supabase.from("crm_activities").select("*").eq("account_id", accountId!).order("at", { ascending: false }).limit(40)).data ?? []) as Activity[]);
  return { contacts: contacts.data ?? [], activities: acts.data ?? [] };
}

export function useFunnel(days: number, enabled: boolean) {
  return q<{ step: string; n: number }[]>(["funnel", days], enabled, async () => ((await supabase.rpc("platform_funnel", { p_days: days })).data ?? []) as { step: string; n: number }[], 5 * 60_000).data ?? [];
}
export function useNewAccounts(days: number, enabled: boolean) {
  return q<NewAccount[]>(["newAccounts", days], enabled, async () => ((await supabase.rpc("platform_new_accounts", { p_days: days })).data ?? []) as NewAccount[], 60_000);
}
export function useTraffic(days: number, enabled: boolean) {
  return q<SiteEvent[]>(["traffic", days], enabled, async () => ((await supabase.from("site_events").select("at, session_id, event, path, referrer, utm").gte("at", new Date(Date.now() - days * 86_400_000).toISOString()).order("at", { ascending: false }).limit(5000)).data ?? []) as SiteEvent[], 5 * 60_000).data ?? [];
}
export type Health = { cron: { job: string; last: string | null; status: string | null }[]; errors_24h: Record<string, number>; active_24h: number; active_7d: number; versions: { version: string; n: number }[]; stale_phones: number };
export function useHealth(enabled: boolean) {
  return q<Health | null>(["health"], enabled, async () => ((await supabase.rpc("platform_health")).data ?? null) as Health | null, 60_000, 180_000).data ?? null;
}
export function useMrr(enabled: boolean) {
  return q<number>(["mrr"], enabled, async () => mrrFromSubscriptions(((await supabase.from("company_subscriptions").select("status, comped, paid_admin_seats, paid_other_seats")).data ?? []) as any[]), 5 * 60_000).data ?? 0;
}
export function useAuditLog(enabled: boolean) {
  return q<AuditRow[]>(["audit"], enabled, async () => ((await supabase.from("audit_log").select("*").order("at", { ascending: false }).limit(100)).data ?? []) as AuditRow[], 30_000).data ?? [];
}
