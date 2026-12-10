"use client";
// app/pilot/ShareFlyer.tsx
// Share the flyer link with other drivers: the phone's share sheet when there is one, a text message, or copy the link.

import React, { useState } from "react";
import { FLYER_SHARE_TEXT, FLYER_URL } from "@/lib/petition/statement";

const HAIR = "rgba(255,255,255,0.18)";
const btn = (primary: boolean): React.CSSProperties => ({
  flex: 1, minWidth: 0, padding: "14px 0", fontSize: 14, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", textAlign: "center", textDecoration: "none", boxSizing: "border-box",
  background: primary ? "#fff" : "transparent", color: primary ? "#000" : "#fff", border: primary ? "none" : `1px solid ${HAIR}`,
});

export default function ShareFlyer() {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const share = async () => {
    try { await navigator.share({ title: "Driver-Driven Performance Initiative", text: FLYER_SHARE_TEXT, url: FLYER_URL }); } catch { /* cancelled */ }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${FLYER_SHARE_TEXT} ${FLYER_URL}`); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt("Copy this link", FLYER_URL); }
  };
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {canShare && <button type="button" onClick={share} style={btn(true)}>Share</button>}
      <a href={`sms:?&body=${encodeURIComponent(`${FLYER_SHARE_TEXT} ${FLYER_URL}`)}`} style={btn(!canShare)}>Text it</a>
      <button type="button" onClick={copy} style={btn(false)}>{copied ? "Copied" : "Copy link"}</button>
    </div>
  );
}
