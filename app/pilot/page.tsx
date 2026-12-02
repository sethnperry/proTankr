// app/pilot/page.tsx
//
// The Gemini driver pilot page, reached from a text-message link (/pilot?code=XXXXXXXX or the short /p/XXXXXXXX).
// A valid code shows the pitch and the signup form; anything else shows a short "invite only" note and no pitch.
// Not indexed, and nothing on the main site links here.

import type { Metadata } from "next";
import { getServiceSupabase } from "@/lib/supabase/serviceClient";
import { codeUsable, normalizeCode } from "@/lib/pilot/code";
import PilotSignup from "./PilotSignup";
import { PILOT_CONSENT_TEXT } from "@/lib/pilot/consent";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Driver Pilot · ProTankr",
  description: "Know what your load weighs before you leave the rack. A two-month driver pilot, free while it runs.",
  robots: { index: false, follow: false },
  openGraph: { title: "Driver Pilot · ProTankr", description: "Know what your load weighs before you leave the rack. Free during the pilot.", type: "website", siteName: "ProTankr" },
};

const MUTE = "rgba(255,255,255,0.7)";
const h2: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)", margin: "30px 0 10px" };
const p: React.CSSProperties = { fontSize: 17, lineHeight: 1.55, margin: "0 0 12px", color: "#fff" };
const li: React.CSSProperties = { fontSize: 17, lineHeight: 1.5, marginBottom: 8, color: "#fff" };

async function checkCode(raw: string | undefined): Promise<boolean> {
  const code = normalizeCode(raw);
  if (!code) return false;
  try {
    const { data } = await getServiceSupabase().from("pilot_codes").select("active, revoked_at").eq("code", code).maybeSingle();
    return codeUsable(data as { active: boolean; revoked_at: string | null } | null);
  } catch { return false; }
}

export default async function PilotPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const ok = await checkCode(code);
  const shell: React.CSSProperties = { minHeight: "100vh", background: "#111111", color: "#fff", fontFamily: "Outfit, system-ui, sans-serif" };
  const col: React.CSSProperties = { maxWidth: 640, margin: "0 auto", padding: "28px 18px 60px" };

  if (!ok) {
    return (
      <div style={shell}><div style={{ ...col, textAlign: "center", paddingTop: 90 }}>
        <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)" }}>PROTANKR</div>
        <h1 style={{ fontSize: 28, margin: "16px 0 10px" }}>Invite only</h1>
        <p style={{ ...p, color: MUTE }}>This page is for drivers who got a link from the pilot organizer. If you did, open the link again from your text message. If it still doesn't work, ask for a new one.</p>
      </div></div>
    );
  }

  return (
    <div style={shell}><div style={col}>
      <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)" }}>PROTANKR · DRIVER PILOT</div>
      <h1 style={{ fontSize: 34, lineHeight: 1.1, margin: "14px 0 16px" }}>Know what your load weighs before you leave the rack.</h1>
      <p style={p}>Straight talk: none of us really knows what our load weighs until a scale says so. This app tells you before you leave the rack. Whatever you typically load, you'll know the weight, and that's confidence.</p>
      <p style={p}>I know nobody wants to do extra for this company. This isn't for them. It's for us.</p>
      <p style={{ ...p, color: MUTE, fontSize: 15 }}>Built by a driver at Gemini. Free during the pilot. The pilot organizer sees pilot data.</p>

      <div style={h2}>What the app does for you</div>
      <ul style={{ paddingLeft: 20, margin: 0 }}>
        <li style={li}>Know what the load weighs, so you can load with confidence</li>
        <li style={li}>Cuts wasted time in the field, which means fewer labor hours</li>
        <li style={li}>Fewer headaches and less stress</li>
        <li style={li}>Everyone works from the same numbers, so no more guessing alone or arguing about whose load was right</li>
        <li style={li}>Clearer, more honest communication between all of us</li>
      </ul>

      <div style={h2}>The pilot · 2 months</div>
      <ul style={{ paddingLeft: 20, margin: 0 }}>
        <li style={li}><b>January:</b> get familiar and set the baseline. Load like you normally do, and use the app alongside it.</li>
        <li style={li}><b>February:</b> everyone in the pilot uses the app on every load. Full use.</li>
        <li style={li}><b>Both months:</b> every load's BOL captured in the app, and shifts started and ended in the app so your hours are recorded. January is the before, February is the after. Without both we have nothing to show the company.</li>
        <li style={li}><b>After:</b> we look at the results together and decide the ask. Depending on how it goes, that could be $3 to $10 more per hour. We take it to the company right away.</li>
      </ul>

      <div style={h2}>What you get</div>
      <p style={p}>If the ask is approved, everyone in the pilot keeps permanent access to the app. Until the results meeting, access is free.</p>
      <p style={p}><b>Overweight tickets:</b> we've been spot-checking loads for a while and the numbers hold up. The more people using it, the lower the risk. If you get an overweight ticket because the app's number was wrong, I'll cover the fine out of my own pocket. If you load past what the app tells you, that's on you.</p>

      <div style={h2}>What's expected</div>
      <p style={p}>If the raise comes through, we keep earning it by using the tools to work less, earn more, and stay productive.</p>
      <p style={p}>The company hasn't given us the tools to load more legally. This is how we show what that's worth.</p>

      <div style={h2}>Sign up</div>
      <PilotSignup code={normalizeCode(code)} consentText={PILOT_CONSENT_TEXT} />
    </div></div>
  );
}
