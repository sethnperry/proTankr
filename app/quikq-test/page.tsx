"use client";
// app/quikq-test/page.tsx
//
// TEMPORARY test page (delete the folder when done): open it on an Android phone and tap each link to see which
// one, if any, opens QuikQ directly. Plain page, no sign-in, no app code involved. Tell the developer which
// ones opened QuikQ, which went to the Play Store page, and which did nothing.

import React, { useState } from "react";

const PKG = "com.quikq.mobile";
const CANDIDATES: { label: string; url: string; note: string }[] = [
  { label: "A. android-app link", url: `android-app://${PKG}`, note: "Chrome's own app link form. Most promising." },
  { label: "B. package only", url: `intent://#Intent;package=${PKG};end`, note: "No action or category." },
  { label: "C. launcher intent (the one in the app today)", url: `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${PKG};end`, note: "Baseline: opened the store page." },
  { label: "D. scheme quikq via intent", url: `intent://#Intent;scheme=quikq;package=${PKG};end`, note: "Works if QuikQ answers quikq://" },
  { label: "E. scheme quikq via intent, with a host", url: `intent://open#Intent;scheme=quikq;package=${PKG};end`, note: "Same, with a host." },
  { label: "F. quikq://", url: "quikq://", note: "Plain custom link." },
  { label: "G. quikqmobile://", url: "quikqmobile://", note: "Guess from the package name." },
  { label: "H. quikq-mobile://", url: "quikq-mobile://", note: "Guess." },
  { label: "I. com.quikq.mobile://", url: `${PKG}://`, note: "Expo's default scheme is often the package name." },
  { label: "J. quikqdigital://", url: "quikqdigital://", note: "Guess from the company name." },
  { label: "K. VIEW intent by package", url: `intent:#Intent;action=android.intent.action.VIEW;package=${PKG};end`, note: "Browsable VIEW with no data." },
  { label: "L. main activity by name", url: `intent://#Intent;package=${PKG};component=${PKG}/.MainActivity;end`, note: "Expo apps usually name it .MainActivity. Chrome may strip it." },
];

const row: React.CSSProperties = { display: "block", padding: "14px 12px", border: "1px solid rgba(255,255,255,0.14)", background: "#161616", color: "#fff", textDecoration: "none", marginBottom: 8 };

export default function QuikQTest() {
  const [custom, setCustom] = useState("");
  return (
    <div style={{ minHeight: "100vh", background: "#111111", color: "#fff", padding: "20px 16px 60px", maxWidth: 520, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 20, margin: "0 0 6px" }}>QuikQ launch test</h1>
      <p style={{ fontSize: 15, lineHeight: 1.45, color: "rgba(255,255,255,0.7)", margin: "0 0 16px" }}>
        Tap each link on your Android phone. Note which one opens QuikQ itself, which goes to the Play Store page, and which does nothing. Come back here between tries.
      </p>
      {CANDIDATES.map((c) => (
        <a key={c.label} href={c.url} style={row}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{c.label}</div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 3 }}>{c.note}</div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginTop: 4, wordBreak: "break-all" }}>{c.url}</div>
        </a>
      ))}
      <div style={{ marginTop: 18, fontSize: 14, color: "rgba(255,255,255,0.7)", marginBottom: 6 }}>Try your own link:</div>
      <input value={custom} onChange={(e) => setCustom(e.target.value)} autoCapitalize="none" autoCorrect="off" placeholder="quikq://something"
        style={{ width: "100%", boxSizing: "border-box", padding: 12, fontSize: 16, color: "#fff", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 0, marginBottom: 8 }} />
      <a href={custom.trim() || "#"} style={{ ...row, textAlign: "center", fontWeight: 800, opacity: custom.trim() ? 1 : 0.4 }}>Open it</a>
    </div>
  );
}
