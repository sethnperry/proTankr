// lib/pilot/onboard.ts
//
// Instant pilot onboarding (server only). Given a petition signer who asked for it, create their account (or reuse it),
// record the consent they accepted, and email the sign-in code and install link. They join the real Gemini Motor Transport
// company (and so see its equipment) only when the owner approves them; a driver already in Gemini is approved at once.
// The link points at our own /auth/confirm with a token_hash, never Supabase's raw action link, which link scanners
// burn (same reason as app/api/admin/invite/route.ts).

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPilotCompanyId } from "./server";
import { buildPilotEmail, codeThrottled } from "./onboardEmail";
import { removeOwnSoloCompanies } from "./removeSolo";
import type { RemovedSolo } from "./removedEquipment";

export class OnboardError extends Error {
  constructor(public code: "no_pilot_company" | "link" | "email", message: string) { super(message); }
}

export type OnboardResult = { userId: string; isNew: boolean; throttled: boolean; status: "pending" | "approved"; firstTime: boolean };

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
  if (!companyId) throw new OnboardError("no_pilot_company", "The Gemini Motor Transport company was not found.");

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "https://protankr.com";
  const redirectTo = `${origin}/auth/confirm`;
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const existing = list?.users?.find((u) => u.email?.toLowerCase() === email);

  // A driver who asks again within a minute gets nothing new: the first email is already on its way.
  type PM = { last_code_at?: string | null; consent_accepted?: boolean; consent_version?: string | null; approved_at?: string | null };
  let pm = null as PM | null;
  if (existing) {
    const { data } = await admin.from("pilot_members").select("last_code_at, consent_accepted, consent_version, approved_at").eq("user_id", existing.id).maybeSingle();
    pm = data as PM | null;
    if (codeThrottled(pm?.last_code_at, now)) return { userId: existing.id, isNew: false, throttled: true, status: pm?.approved_at ? "approved" : "pending", firstTime: false };
  }

  const type = existing ? "magiclink" : "invite";
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink(
    existing ? { type: "magiclink", email, options: { redirectTo } } : { type: "invite", email, options: { redirectTo, data: { company_id: companyId, role: "driver" } } },
  );
  const hashed = link?.properties?.hashed_token;
  const userId = existing?.id ?? link?.user?.id ?? null;
  if (linkErr || !hashed || !userId) throw new OnboardError("link", linkErr?.message ?? "Could not generate a sign-in link.");
  const confirmUrl = `${redirectTo}?token_hash=${encodeURIComponent(hashed)}&type=${type}`;

  // A driver who is already in Gemini Motor Transport is approved at once. Anyone else waits for the owner: they can
  // sign in and try the app on their own account, but see none of the company's equipment until approved.
  const nowIso = new Date(now).toISOString();
  const { data: member } = await admin.from("user_companies").select("company_id").eq("user_id", userId).eq("company_id", companyId).maybeSingle();
  const alreadyIn = !!member;
  const { data: prof } = await admin.from("profiles").select("display_name").eq("user_id", userId).maybeSingle();
  if (!(prof as { display_name?: string | null } | null)?.display_name?.trim()) {
    await admin.from("profiles").upsert({ user_id: userId, display_name: o.name.trim().replace(/\s+/g, " ").slice(0, 80), updated_at: nowIso }, { onConflict: "user_id" });
  }
  // The consent is recorded once, as shown to the driver; a later resend only notes when the code went out.
  const consentOnFile = pm?.consent_accepted === true && pm?.consent_version === o.consentVersion;
  await admin.from("pilot_members").upsert(
    consentOnFile
      ? { user_id: userId, company_id: companyId, last_code_at: nowIso, ...(alreadyIn && !pm?.approved_at ? { approved_at: nowIso } : {}) }
      : { user_id: userId, company_id: companyId, consent_accepted: true, consent_version: o.consentVersion, consent_text: o.consentText, consent_at: nowIso, last_code_at: nowIso, ...(alreadyIn ? { approved_at: nowIso } : {}) },
    { onConflict: "user_id" },
  );

  const msg = buildPilotEmail({ code: link?.properties?.email_otp ?? "", confirmUrl, installUrl: `${origin}/install`, loginUrl: `${origin}/login` });
  await sendEmail({ to: email, subject: msg.subject, html: msg.html, text: msg.text });
  return { userId, isNew: !existing, throttled: false, status: alreadyIn || pm?.approved_at ? "approved" : "pending", firstTime: !pm };
}

/**
 * The owner's approval: the driver joins Gemini Motor Transport as a driver and sees its equipment. Their active company
 * becomes Gemini unless they belong to another real (non-solo) company, which stays as it is.
 */
export async function approvePilotMember(admin: SupabaseClient, userId: string, nowMs = Date.now()): Promise<{ companyId: string; removed: RemovedSolo[] }> {
  const companyId = await loadPilotCompanyId(admin);
  if (!companyId) throw new OnboardError("no_pilot_company", "The Gemini Motor Transport company was not found.");
  const nowIso = new Date(nowMs).toISOString();
  await admin.from("user_companies").upsert({ user_id: userId, company_id: companyId, role: "driver" }, { onConflict: "user_id,company_id", ignoreDuplicates: true });
  const { data: ucs } = await admin.from("user_companies").select("company_id").eq("user_id", userId);
  const otherIds = ((ucs ?? []) as { company_id: string }[]).map((r) => r.company_id).filter((id) => id !== companyId);
  const { data: others } = otherIds.length ? await admin.from("companies").select("company_id, is_solo").in("company_id", otherIds) : { data: [] };
  const hasRealOther = ((others ?? []) as { is_solo: boolean }[]).some((c) => !c.is_solo);
  if (!hasRealOther) await admin.from("user_settings").upsert({ user_id: userId, active_company_id: companyId, updated_at: nowIso }, { onConflict: "user_id" });
  await admin.from("pilot_members").update({ approved_at: nowIso }).eq("user_id", userId);
  // Only once they are in the fleet and it is their active company, so the solo one they signed in with can go.
  let removed: RemovedSolo[] = [];
  if (!hasRealOther) { try { removed = (await removeOwnSoloCompanies(admin, userId, companyId)).snapshots; } catch { /* the approval stands; the leftover can be removed by hand */ } }
  return { companyId, removed };
}

export function approvedEmail(origin: string): { subject: string; html: string; text: string } {
  const subject = "You're approved for the ProTankr pilot";
  const text = `You're approved. Open ProTankr and sign in again to see the company's equipment.\n\n${origin}/login\n\nPractice only until the Company has signed and the pilot has started. We will email the start date.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;max-width:480px"><p><b>You're approved.</b> Open ProTankr and sign in again to see the company's equipment.</p><p><a href="${origin}/login">Open ProTankr</a></p><p style="background:#fff8e6;border:1px solid #f0c36d;padding:10px;color:#7a5200"><b>Practice only.</b> Do not load for maximum payload until the Company has signed and the pilot has started. We will email the start date.</p></div>`;
  return { subject, html, text };
}
