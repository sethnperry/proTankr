// app/pilot/page.tsx
//
// The driver pilot intake page, reached from the QR code on the printed sell sheet (or a link). A title and the intake
// form, nothing else. Submitting sends the details to the organizer, who sets each driver up by hand. Not indexed.

import type { Metadata } from "next";
import PilotSignup from "./PilotSignup";
import { PILOT_CONSENT_TEXT } from "@/lib/pilot/consent";

export const metadata: Metadata = {
  title: "Driver Pilot · ProTankr",
  description: "Know what you weigh before you leave the terminal. One-month driver pilot. Permanent access for everyone who takes part.",
  robots: { index: false, follow: false },
  openGraph: { title: "Driver Pilot · ProTankr", description: "Know what you weigh before you leave the terminal. One month, permanent access for everyone who takes part.", type: "website", siteName: "ProTankr" },
};

export default function PilotPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#111111", color: "#fff", fontFamily: "Outfit, system-ui, sans-serif" }}>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "28px 18px 60px" }}>
        <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)" }}>PROTANKR · DRIVER PILOT</div>
        <h1 style={{ fontSize: 34, lineHeight: 1.1, margin: "14px 0 20px" }}>Driver Pilot Sign-Up</h1>
        <PilotSignup consentText={PILOT_CONSENT_TEXT} />
      </div>
    </div>
  );
}
