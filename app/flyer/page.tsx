// app/flyer/page.tsx
//
// The driver flyer as a page: the flyer itself, a button to the petition, a download for the PDF, and sharing.
// This is the link drivers pass to each other, so the preview image is the flyer. Not indexed.

import type { Metadata } from "next";
import ShareFlyer from "../pilot/ShareFlyer";
import { PETITION_COMPANY, PETITION_TITLE } from "@/lib/petition/statement";

export const metadata: Metadata = {
  title: `${PETITION_TITLE} · Flyer`,
  description: PETITION_COMPANY,
  robots: { index: false, follow: false },
  openGraph: { title: PETITION_TITLE, description: PETITION_COMPANY, type: "website", siteName: "ProTankr", images: [{ url: "/driver-pilot-flyer.png", width: 1275, height: 1650 }] },
};

export default function FlyerPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#111111", color: "#fff", fontFamily: "Outfit, system-ui, sans-serif" }}>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 14px 40px" }}>
        <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)" }}>{PETITION_COMPANY}</div>
        <h1 style={{ fontSize: 28, lineHeight: 1.15, margin: "12px 0 16px" }}>{PETITION_TITLE}</h1>
        <a href="/pilot" style={{ display: "block", textAlign: "center", padding: "17px 0", background: "#fff", color: "#000", fontSize: 16, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", textDecoration: "none" }}>Sign the petition</a>
        <div style={{ margin: "16px 0 6px", fontSize: 13, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)" }}>Send this to other drivers</div>
        <ShareFlyer />
        {/* The flyer is white paper: show it as a picture so it keeps its look, with the PDF for printing. */}
        <a href="/driver-pilot-flyer.pdf" target="_blank" rel="noopener" style={{ display: "block", marginTop: 18 }}>
          <img src="/driver-pilot-flyer.png" alt="Driver-Driven Performance Initiative flyer" style={{ width: "100%", height: "auto", display: "block", background: "#fff" }} />
        </a>
        <a href="/driver-pilot-flyer.pdf" target="_blank" rel="noopener" style={{ display: "block", marginTop: 14, textAlign: "center", color: "rgba(255,255,255,0.8)", fontSize: 15, fontWeight: 700, textDecoration: "underline" }}>Download the PDF to print</a>
        <div style={{ marginTop: 40, textAlign: "center", fontSize: 11, letterSpacing: "0.18em", color: "rgba(255,255,255,0.28)" }}>POWERED BY PROTANKR</div>
      </div>
    </div>
  );
}
