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
  description: "Know what you weigh before you leave the terminal. A one-month driver pilot. Permanent access for everyone who takes part.",
  robots: { index: false, follow: false },
  openGraph: { title: "Driver Pilot · ProTankr", description: "Know what you weigh before you leave the terminal. One month, permanent access for everyone who takes part.", type: "website", siteName: "ProTankr" },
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
      <h1 style={{ fontSize: 34, lineHeight: 1.1, margin: "14px 0 16px" }}>Know what you weigh before you ever leave the terminal.</h1>
      <p style={p}>We built an application that tells us what we weigh before we leave the terminal. It has virtually eliminated the worry about overweight tickets.</p>
      <p style={p}>By focusing on what the driver needs, it turned into something more. An unfortunate byproduct is that it also benefits the company. It lets you load more product. It lets us communicate with each other seamlessly, which cuts the man hours lost to friction in the field. It gives greater visibility of shared equipment. It's terrible, and the list goes on.</p>
      <p style={p}>But we thought of another way it can benefit the driver.</p>

      <div style={h2}>The plan</div>
      <p style={p}>We get as many volunteers as we can in our area to run a one month pilot. Then we bring the results to the company right away, with an offer. I have a good idea what the increased revenue is worth, and I'm going to propose a six dollar raise. But we should agree on the ask together, after we look at the pilot results.</p>
      <p style={p}>Like you, I expect the company will reject it. If so, we simply go back to business as usual. But even a private company has a fiduciary duty to make informed, reasonably prudent decisions after reviewing the relevant information. If they aren't legally required to maximize profits, they'll at least break out a calculator and see this is a bargain.</p>

      <div style={h2}>What you get</div>
      <ul style={{ paddingLeft: 20, margin: 0 }}>
        <li style={li}><b>Permanent access to the app, whatever company you work for.</b> If you ever leave, you take your performance with you.</li>
        <li style={li}><b>Overweight tickets are covered.</b> If following the app results in an overweight ticket during the pilot, the cost is fully reimbursed.</li>
        <li style={li}><b>A say in the ask.</b> We look at the results together before anything goes to the company.</li>
      </ul>

      <div style={h2}>What we ask of you</div>
      <p style={p}>Use the app on your loads, capture each BOL in it, and start and end your shifts in it. That's the data we take to the company. Without it we have nothing to show them.</p>
      <p style={{ ...p, color: MUTE, fontSize: 15 }}>Built by a driver at Gemini. The pilot organizer sees pilot data. Anything shared with the company is combined and anonymized.</p>

      <div style={h2}>Sign up</div>
      <PilotSignup code={normalizeCode(code)} consentText={PILOT_CONSENT_TEXT} />
    </div></div>
  );
}
