// lib/pilot/onboard.ts
//
// Instant pilot onboarding (server only). Given a petition signer who asked for it, create their account (or reuse it),
// enroll them in the Gemini Pilot company with the consent they accepted, and email the sign-in code and install link.
// The link points at our own /auth/confirm with a token_hash, never Supabase's raw action link, which link scanners
// burn (same reason as app/api/admin/invite/route.ts).

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPilotCompanyId } from "./server";
import { buildPilotEmail, codeThrottled } from "./onboardEmail";

export class OnboardError extends Error {
  constructor(public code: "no_pilot_company" | "link" | "email", message: string) { super(message); }
}

export type OnboardResult = { userId: string; isNew: boolean; throttled: boolean };

export async function sendEmail(o: { to: string; subject: string; html: string; text?: string; replyTo?: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new OnboardError("email", "RESEND_API_KEY not set.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from: `ProTankr <${process.env.INVITE_FROM_EMAIL ?? "noreply@protankr.com"}>`, to: [o.to], subject: o.subject, html: o.html, text: o.text, reply_to: o.replyTo }),
  });
  if (!res.ok) throw new OnboardError("email", `Resend error ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export async function onboardPilotDriver(admin: SupabaseClient, o: { email: string; name: string; consentText: string; consentVersion: string; nowMs?: number }): Promise<OnboardResult> {
  const now = o.nowMs ?? Date.now();
  const email = o.email.trim().toLowerCase();
  const companyId = await loadPilotCompanyId(admin);
  if (!companyId) throw new OnboardError("no_pilot_company", "The Gemini Pilot company does not exist.");

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "https://protankr.com";
  const redirectTo = `${origin}/auth/confirm`;
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const existing = list?.users?.find((u) => u.email?.toLowerCase() === email);

  // A driver who asks again within a minute gets nothing new: the first email is already on its way.
  type PM = { last_code_at?: string | null; consent_accepted?: boolean; consent_version?: string | null };
  let pm = null as PM | null;
  if (existing) {
    const { data } = await admin.from("pilot_members").select("last_code_at, consent_accepted, consent_version").eq("user_id", existing.id).maybeSingle();
    pm = data as PM | null;
    if (codeThrottled(pm?.last_code_at, now)) return { userId: existing.id, isNew: false, throttled: true };
  }

  const type = existing ? "magiclink" : "invite";
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink(
    existing ? { type: "magiclink", email, options: { redirectTo } } : { type: "invite", email, options: { redirectTo, data: { company_id: companyId, role: "driver" } } },
  );
  const hashed = link?.properties?.hashed_token;
  const userId = existing?.id ?? link?.user?.id ?? null;
  if (linkErr || !hashed || !userId) throw new OnboardError("link", linkErr?.message ?? "Could not generate a sign-in link.");
  const confirmUrl = `${redirectTo}?token_hash=${encodeURIComponent(hashed)}&type=${type}`;

  // Enroll. A driver who already belongs to another company keeps that one as it is: only the pilot record is added,
  // so their real company stays their active one. A brand-new account joins the pilot company as a driver.
  const nowIso = new Date(now).toISOString();
  const { count: otherCompanies } = await admin.from("user_companies").select("company_id", { count: "exact", head: true }).eq("user_id", userId).neq("company_id", companyId);
  if (!(otherCompanies && otherCompanies > 0)) {
    await admin.from("user_companies").upsert({ user_id: userId, company_id: companyId, role: "driver" }, { onConflict: "user_id,company_id", ignoreDuplicates: true });
    await admin.from("user_settings").upsert({ user_id: userId, active_company_id: companyId, updated_at: nowIso }, { onConflict: "user_id" });
  }
  const { data: prof } = await admin.from("profiles").select("display_name").eq("user_id", userId).maybeSingle();
  if (!(prof as { display_name?: string | null } | null)?.display_name?.trim()) {
    await admin.from("profiles").upsert({ user_id: userId, display_name: o.name.trim().replace(/\s+/g, " ").slice(0, 80), updated_at: nowIso }, { onConflict: "user_id" });
  }
  // The consent is recorded once, as shown to the driver; a later resend only notes when the code went out.
  const consentOnFile = pm?.consent_accepted === true && pm?.consent_version === o.consentVersion;
  await admin.from("pilot_members").upsert(
    consentOnFile
      ? { user_id: userId, company_id: companyId, last_code_at: nowIso }
      : { user_id: userId, company_id: companyId, consent_accepted: true, consent_version: o.consentVersion, consent_text: o.consentText, consent_at: nowIso, last_code_at: nowIso },
    { onConflict: "user_id" },
  );

  const msg = buildPilotEmail({ code: link?.properties?.email_otp ?? "", confirmUrl, installUrl: `${origin}/install`, loginUrl: `${origin}/login` });
  await sendEmail({ to: email, subject: msg.subject, html: msg.html, text: msg.text });
  return { userId, isNew: !existing, throttled: false };
}
