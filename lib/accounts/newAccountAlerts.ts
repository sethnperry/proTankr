// lib/accounts/newAccountAlerts.ts
// Run on the five-minute tick: push the owner about each account created since the last run, once. Pilot drivers have
// their own push ("waiting for approval"), so those are marked but not announced twice. Server only; best effort.

import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { sendPush } from "@/lib/push/send";
import { ownerSubs } from "@/lib/petition/notify";
import { newAccountPushText, type NewAccount } from "./newAccounts";

export async function runNewAccountAlerts(): Promise<number> {
  const admin = getServiceSupabase();
  const { data, error } = await admin.rpc("account_alerts_pending");
  if (error || !data?.length) return 0;
  const rows = data as NewAccount[];
  const subs = await ownerSubs(admin);
  let sent = 0;
  for (const a of rows) {
    if (a.kind === "pilot" || !subs.length) continue;
    sent += await sendPush(subs, { ...newAccountPushText(a), url: "/superadmin", tag: `new-account-${a.user_id}` });
  }
  // Marked even with no phone to push to, so a run never repeats itself.
  await admin.from("new_account_alerts").upsert(rows.map((a) => ({ user_id: a.user_id })), { onConflict: "user_id", ignoreDuplicates: true });
  return sent;
}
