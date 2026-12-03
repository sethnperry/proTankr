// app/pilot/page.tsx
//
// The driver pilot intake page, reached from the QR code on the printed sell sheet (or a link). A short pitch, then the
// intake form. Submitting sends the details to the organizer, who sets each driver up by hand. Not indexed.

import type { Metadata } from "next";
import PilotSignup from "./PilotSignup";
import { PILOT_CONSENT_TEXT } from "@/lib/pilot/consent";

export const metadata: Metadata = {
  title: "Driver Pilot · ProTankr",
  description: "Know what you weigh before you leave the terminal. One-month driver pilot. Permanent access for everyone who takes part.",
  robots: { index: false, follow: false },
  openGraph: { title: "Driver Pilot · ProTankr", description: "Know what you weigh before you leave the terminal. One month, permanent access for everyone who takes part.", type: "website", siteName: "ProTankr" },
};

const h2: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)", margin: "28px 0 10px" };
const p: React.CSSProperties = { fontSize: 17, lineHeight: 1.55, margin: "0 0 12px", color: "#fff" };
const li: React.CSSProperties = { fontSize: 17, lineHeight: 1.5, marginBottom: 8, color: "#fff" };

export default function PilotPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#111111", color: "#fff", fontFamily: "Outfit, system-ui, sans-serif" }}>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "28px 18px 60px" }}>
        <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)" }}>PROTANKR · DRIVER PILOT</div>
        <h1 style={{ fontSize: 34, lineHeight: 1.1, margin: "14px 0 16px" }}>Know what you weigh before you ever leave the terminal.</h1>
        <p style={p}>A one month pilot run by drivers. We use the app, we bring the results to the company, and we ask for a six dollar raise together.</p>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}><b>Permanent access</b> to the app, whatever company you work for.</li>
          <li style={li}><b>Overweight tickets covered</b> if you followed the app during the pilot.</li>
          <li style={li}><b>One thing to do:</b> use it on your loads, capture each BOL, and start and end your shifts in it.</li>
        </ul>
        <p style={{ ...p, color: "rgba(255,255,255,0.7)", fontSize: 15, marginTop: 14 }}>Fill this out and I'll set you up personally, and answer any questions. Built by a driver at Gemini.</p>

        <div style={h2}>Sign up</div>
        <PilotSignup consentText={PILOT_CONSENT_TEXT} />
      </div>
    </div>
  );
}
