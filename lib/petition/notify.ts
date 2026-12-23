// lib/petition/notify.ts
// A push to the owner's phones when someone signs the petition. Server only, best effort: a failure here never touches
// the signer. The text has the first name, shift and running total, never an email.

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPush, type StoredSub } from "@/lib/push/send";
import { petitionPushText, pilotPendingPushText } from "./pushText";

export async function ownerSubs(admin: SupabaseClient): Promise<StoredSub[]> {
  const { data: owners } = await admin.from("super_admins").select("user_id");
  const ids = ((owners ?? []) as { user_id: string }[]).map((o) => o.user_id);
  if (!ids.length) return [];
  const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").in("user_id", ids);
  return (subs ?? []) as StoredSub[];
}

export async function pushPetitionSigned(admin: SupabaseClient, signatureId: string, name: string, shift: string | null): Promise<number> {
  const rows = await ownerSubs(admin);
  if (!rows.length) return 0;
  const { count } = await admin.from("petition_signatures").select("signature_id", { count: "exact", head: true }).is("withdrawn_at", null);
  return sendPush(rows, { ...petitionPushText(name, shift, count ?? 0), url: "/superadmin", tag: `petition-${signatureId}` });
}

/** A pilot driver asked for the app and is waiting for the owner's approval. */
export async function pushPilotPending(admin: SupabaseClient, userId: string, name: string): Promise<number> {
  const rows = await ownerSubs(admin);
  if (!rows.length) return 0;
  return sendPush(rows, { ...pilotPendingPushText(name), url: "/superadmin", tag: `pilot-pending-${userId}` });
}
