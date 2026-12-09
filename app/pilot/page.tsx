// app/pilot/page.tsx
//
// The driver petition page, reached from the QR code on the flyer (or a link): a title and the petition form with a
// drawn signature, nothing else. Not indexed.

import type { Metadata } from "next";
import PetitionForm from "./PetitionForm";
import { PETITION_COMPANY, PETITION_NOTICE, PETITION_STATEMENT, PETITION_TITLE } from "@/lib/petition/statement";

export const metadata: Metadata = {
  title: PETITION_TITLE,
  description: PETITION_COMPANY,
  robots: { index: false, follow: false },
  openGraph: { title: PETITION_TITLE, description: "Sign the driver petition.", type: "website", siteName: "ProTankr" },
};

export default function PilotPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#111111", color: "#fff", fontFamily: "Outfit, system-ui, sans-serif" }}>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "28px 18px 40px" }}>
        <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)" }}>{PETITION_COMPANY}</div>
        <h1 style={{ fontSize: 30, lineHeight: 1.15, margin: "14px 0 20px" }}>{PETITION_TITLE}</h1>
        <PetitionForm statement={PETITION_STATEMENT} notice={PETITION_NOTICE} />
        <div style={{ marginTop: 48, textAlign: "center", fontSize: 11, letterSpacing: "0.18em", color: "rgba(255,255,255,0.28)" }}>POWERED BY PROTANKR</div>
      </div>
    </div>
  );
}
