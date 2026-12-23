// app/api/trips/dr/route.ts
//
// Emails the customer copy of a Delivery Receipt for one finished delivery. Who may ask: the trip's driver, the delivering
// driver, or company staff. This route builds ONLY the customer copy of ONE delivery: it can't attach the Order Packet and
// it never shows load-side information. The address is whatever the driver entered for the customer, so it is never
// checked against the Order Packet list (that list is for internal addresses only).

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { loadDrBundle } from "@/lib/trips/drServer";
import { buildDrs, drHtml } from "@/lib/trips/dr";
import { signaturePng } from "@/lib/trips/signaturesServer";

export const runtime = "nodejs";
const STAFF = new Set(["owner", "admin", "lead", "dispatch"]);
const MAX_PER_DAY = 40;

export async function POST(req: NextRequest) {
  try {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    const caller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const me = (await caller.auth.getUser(token)).data.user;
    if (!me) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    const body = (await req.json().catch(() => ({}))) as { tripId?: string; deliveryId?: string; to?: string };
    const tripId = String(body.tripId ?? ""), deliveryId = String(body.deliveryId ?? ""), to = String(body.to ?? "").trim().toLowerCase();
    if (!/^[0-9a-f-]{36}$/i.test(tripId) || !/^[0-9a-f-]{36}$/i.test(deliveryId)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    if (!/^\S+@\S+\.\S+$/.test(to)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

    const admin = getServiceSupabase();
    const b = await loadDrBundle(admin, tripId);
    if (!b) return NextResponse.json({ error: "Trip not found." }, { status: 404 });
    const d = b.deliveries.find((x) => x.delivery_id === deliveryId);
    if (!d) return NextResponse.json({ error: "Delivery not found." }, { status: 404 });
    const { data: mem } = await admin.from("user_companies").select("role").eq("company_id", b.trip.company_id).eq("user_id", me.id).maybeSingle();
    const mine = b.trip.driver_id === me.id || d.delivering_driver_id === me.id;
    if (!mem || (!mine && !STAFF.has(String((mem as { role: string }).role)))) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await admin.from("delivery_receipt_sends").select("send_id", { count: "exact", head: true }).eq("sent_by", me.id).gte("sent_at", since);
    if ((count ?? 0) >= MAX_PER_DAY) return NextResponse.json({ error: "Daily limit reached. Try again tomorrow." }, { status: 429 });

    const drs = buildDrs(b.input, b.names, b.carrier, "customer", { deliveryId });
    if (!drs.length) return NextResponse.json({ error: "That delivery isn't finished yet." }, { status: 409 });
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Email isn't set up." }, { status: 500 });
    const from = process.env.INVITE_FROM_EMAIL ?? "noreply@protankr.com";
    for (const dr of drs) {
      // Mail clients don't show inline SVG, so each drawn signature rides along as a small PNG the receipt points at.
      const attachments: { filename: string; content: string; content_id: string }[] = [];
      const cid: { consignee?: string; driver?: string } = {};
      try {
        if (dr.consigneeSignature) { attachments.push({ filename: "consignee-signature.png", content: await signaturePng(dr.consigneeSignature), content_id: "sig-consignee" }); cid.consignee = "cid:sig-consignee"; }
        if (dr.driverSignature) { attachments.push({ filename: "driver-signature.png", content: await signaturePng(dr.driverSignature), content_id: "sig-driver" }); cid.driver = "cid:sig-driver"; }
      } catch { /* the receipt still goes, with "(signed)" as before */ }
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ from: `${b.carrier.name ?? "ProTankr"} <${from}>`, to: [to], reply_to: b.carrier.email ?? undefined, subject: `Delivery Receipt${dr.orderNumber ? ` - Order ${dr.orderNumber}` : ""} - ${dr.site}`, html: drHtml(dr, undefined, cid), ...(attachments.length ? { attachments } : {}) }),
      });
      if (!res.ok) return NextResponse.json({ error: `Couldn't send the email (${res.status}).` }, { status: 502 });
      await admin.from("delivery_receipt_sends").insert({ delivery_id: deliveryId, trip_id: tripId, order_id: dr.orderId, sent_by: me.id, sent_to: to, copy_type: "customer" });
    }
    await admin.from("trip_deliveries").update({ dr_copy_sent_at: new Date().toISOString() }).eq("delivery_id", deliveryId);
    return NextResponse.json({ ok: true, sent: drs.length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
