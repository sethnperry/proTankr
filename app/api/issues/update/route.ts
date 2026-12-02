// app/api/issues/update/route.ts
//
// POST { id, status, note?, version?, assignToMe? } -> a company admin (or ProTankr admin) changes a report's status. When it
// is resolved the reporter gets a push saying so. The write goes through here so the push can follow it.

import { NextRequest, NextResponse } from "next/server";
import { callerId, companyRole, isCompanyAdmin } from "@/lib/auth/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { sendPush, type StoredSub } from "@/lib/push/send";

export const runtime = "nodejs";
const STATUSES = ["new", "triaged", "in_progress", "resolved", "wont_fix"];

export async function POST(req: NextRequest) {
  const uid = await callerId(req);
  if (!uid) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const b: any = await req.json().catch(() => ({}));
  const id = String(b.id ?? ""), status = String(b.status ?? "");
  if (!id || !STATUSES.includes(status)) return NextResponse.json({ error: "id and a valid status are required." }, { status: 400 });
  const admin = getServiceSupabase();
  const { data: t } = await admin.from("support_tickets").select("ticket_id, reporter_id, company_id, category").eq("ticket_id", id).maybeSingle();
  const row = t as { reporter_id: string; company_id: string | null; category: string } | null;
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { data: sa } = await admin.from("super_admins").select("user_id").eq("user_id", uid).maybeSingle();
  const allowed = !!sa || (!!row.company_id && isCompanyAdmin(await companyRole(uid, row.company_id)));
  if (!allowed) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const now = new Date().toISOString();
  const done = status === "resolved" || status === "wont_fix";
  const patch: Record<string, unknown> = { status, updated_at: now };
  if (status !== "new" && status !== "resolved" && status !== "wont_fix") patch.triaged_at = now;
  if (b.assignToMe) patch.assignee_id = uid;
  if (typeof b.note === "string") patch.resolution_note = b.note.trim().slice(0, 500) || null;
  if (typeof b.version === "string") patch.resolved_in_version = b.version.trim().slice(0, 40) || null;
  if (done) { patch.resolved_at = now; patch.resolved_by = uid; } else { patch.resolved_at = null; patch.resolved_by = null; }
  const { error } = await admin.from("support_tickets").update(patch).eq("ticket_id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await admin.from("audit_log").insert({ actor_id: uid, action: "ticket.status", target_type: "support_ticket", target_id: id, detail: { status, version: patch.resolved_in_version ?? null } }).then(() => null, () => null);
  if (status === "resolved" && row.reporter_id !== uid) {
    const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", row.reporter_id);
    const ver = typeof b.version === "string" && b.version.trim() ? ` in version ${b.version.trim()}` : "";
    await sendPush((subs ?? []) as StoredSub[], { title: "Your report was fixed", body: `${row.category}: fixed${ver}.${patch.resolution_note ? ` ${String(patch.resolution_note).slice(0, 80)}` : ""}`, url: "/planner/home", tag: `ticket-${id}` }).catch(() => 0);
  }
  return NextResponse.json({ ok: true });
}
