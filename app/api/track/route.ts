// app/api/track/route.ts
//
// POST { event, path, session, referrer, utm } -> one row in site_events. No sign-in (visitors have none). Only a fixed list
// of events is accepted, text is cut short, and nothing personal is stored: a random per-tab session id, the page, where
// they came from. Never fails loudly: a tracking problem must not become a visitor's problem.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";

export const runtime = "nodejs";
const EVENTS = new Set(["page_view", "signup_started", "signup_completed", "deck_open"]);
const cut = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);

export async function POST(req: NextRequest) {
  try {
    const b: any = await req.json().catch(() => ({}));
    const event = String(b.event ?? "");
    if (!EVENTS.has(event)) return NextResponse.json({ ok: false }, { status: 400 });
    const utm: Record<string, string> = {};
    for (const k of ["source", "medium", "campaign"]) { const v = cut(b.utm?.[k], 60); if (v) utm[k] = v; }
    await getServiceSupabase().from("site_events").insert({ event, path: cut(b.path, 120), session_id: cut(b.session, 40), referrer: cut(b.referrer, 200), utm, props: {} });
  } catch { /* tracking is best effort */ }
  return NextResponse.json({ ok: true });
}
