// app/api/issues/notify/route.ts
//
// POST { id } -> email ProTankr about a report marked "I'm stuck right now". Only the reporter may call it, once per report.
// The alert address is ISSUE_ALERT_EMAIL (falls back to the early-access address). Uses the same Resend setup as the invites.

import { NextRequest, NextResponse } from "next/server";
import { callerId } from "@/lib/auth/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";

export const runtime = "nodejs";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

export async function POST(req: NextRequest) {
  const uid = await callerId(req);
  if (!uid) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const id = String((await req.json().catch(() => ({}))).id ?? "");
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });
  const admin = getServiceSupabase();
  const { data: t } = await admin.from("support_tickets").select("ticket_id, reporter_id, company_id, severity, category, type, body, context, created_at").eq("ticket_id", id).maybeSingle();
  const row = t as any;
  if (!row || row.reporter_id !== uid || row.severity !== "blocking") return NextResponse.json({ ok: true, sent: false });
  if (Date.now() - Date.parse(row.created_at) > 15 * 60_000) return NextResponse.json({ ok: true, sent: false });
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ ok: true, sent: false });
  const [{ data: prof }, { data: co }] = await Promise.all([
    admin.from("profiles").select("display_name").eq("user_id", uid).maybeSingle(),
    row.company_id ? admin.from("companies").select("company_name").eq("company_id", row.company_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const who = `${(prof as any)?.display_name ?? "A driver"}${(co as any)?.company_name ? ` · ${(co as any).company_name}` : ""}`;
  const ctx = row.context ?? {};
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
    <h2 style="margin:0 0 8px">Stuck: ${esc(row.category)}</h2>
    <p style="margin:0 0 12px"><b>${esc(who)}</b> says they are stuck right now.</p>
    <p style="margin:0 0 12px;white-space:pre-wrap">${esc(row.body) || "<i>No note.</i>"}</p>
    <p style="margin:0;color:#666;font-size:13px">Screen ${esc(ctx.path)} · version ${esc(ctx.version) || "dev"} · ${ctx.online === false ? "offline" : "online"}</p>
    <p style="margin:12px 0 0"><a href="https://www.protankr.com/superadmin">Open the ProTankr Dashboard</a></p></div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from: `ProTankr <${process.env.INVITE_FROM_EMAIL ?? "noreply@protankr.com"}>`, to: [process.env.ISSUE_ALERT_EMAIL ?? "sethnperry@gmail.com"], subject: `STUCK · ${row.category} · ${who}`, html }),
  }).catch(() => null);
  return NextResponse.json({ ok: true, sent: !!res?.ok });
}
