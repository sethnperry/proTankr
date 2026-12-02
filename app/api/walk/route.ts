// app/api/walk/route.ts
//
// GET /api/walk?f=<deck file>&c=<contact id> -> a tracked link to one of the PDFs in /walkthroughs. Opening it records a
// "deck opened" note on that contact's account, then sends the reader to the PDF. Without a contact id it just redirects.

import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";

export const runtime = "nodejs";
const FILES = new Set(["ProTankr_Overview.pdf", "ProTankr_Driver_Walkthrough.pdf", "ProTankr_Splash_Blending_SOP.pdf"]);

export async function GET(req: NextRequest) {
  const f = req.nextUrl.searchParams.get("f") ?? "";
  const c = req.nextUrl.searchParams.get("c") ?? "";
  const file = FILES.has(f) ? f : "ProTankr_Overview.pdf";
  if (/^[0-9a-f-]{36}$/i.test(c)) {
    try {
      const admin = getServiceSupabase();
      const { data: ct } = await admin.from("crm_contacts").select("account_id, name").eq("contact_id", c).maybeSingle();
      const row = ct as { account_id: string; name: string } | null;
      if (row) {
        await admin.from("crm_activities").insert({ account_id: row.account_id, contact_id: c, type: "deck_opened", summary: `${row.name} opened ${file}` });
        await admin.from("crm_accounts").update({ last_touch_at: new Date().toISOString() }).eq("account_id", row.account_id);
      }
    } catch { /* never block the reader */ }
  }
  return NextResponse.redirect(new URL(`/walkthroughs/${file}`, req.url), 307);
}
