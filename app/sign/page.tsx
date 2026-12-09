// app/sign/page.tsx
//
// The driver petition page, reached from the QR code on the flyer (or a link): a title and the petition form with a
// drawn signature, nothing else. Not indexed.

import type { Metadata } from "next";
import PetitionForm from "./PetitionForm";
import { PETITION_NOTICE, PETITION_STATEMENT, PETITION_TITLE } from "@/lib/petition/statement";

export const metadata: Metadata = {
  title: "Driver Petition · ProTankr",
  description: "Sign the driver petition.",
  robots: { index: false, follow: false },
  openGraph: { title: "Driver Petition · ProTankr", description: "Sign the driver petition.", type: "website", siteName: "ProTankr" },
};

export default function PilotPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#111111", color: "#fff", fontFamily: "Outfit, system-ui, sans-serif" }}>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "28px 18px 60px" }}>
        <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)" }}>PROTANKR</div>
        <h1 style={{ fontSize: 34, lineHeight: 1.1, margin: "14px 0 20px" }}>{PETITION_TITLE}</h1>
        <PetitionForm statement={PETITION_STATEMENT} notice={PETITION_NOTICE} />
      </div>
    </div>
  );
}
