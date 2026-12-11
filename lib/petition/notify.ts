// lib/petition/notify.ts
// A push to the owner's phones when someone signs the petition. Server only, best effort: a failure here never touches
// the signer. The text has the first name, shift and running total, never an email.

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPush, type StoredSub } from "@/lib/push/send";
import { petitionPushText } from "./pushText";

export async function pushPetitionSigned(admin: SupabaseClient, signatureId: string, name: string, shift: string | null): Promise<number> {
  const { data: owners } = await admin.from("super_admins").select("user_id");
  const ids = ((owners ?? []) as { user_id: string }[]).map((o) => o.user_id);
  if (!ids.length) return 0;
  const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").in("user_id", ids);
  const rows = (subs ?? []) as StoredSub[];
  if (!rows.length) return 0;
  const { count } = await admin.from("petition_signatures").select("signature_id", { count: "exact", head: true }).is("withdrawn_at", null);
  const t = petitionPushText(name, shift, count ?? 0);
  return sendPush(rows, { ...t, url: "/superadmin", tag: `petition-${signatureId}` });
}
