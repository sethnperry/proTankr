"use client";
// app/pilot/CodeRequest.tsx
// The optional "try the app" step: consent, then "Email me my sign-in code". Used after signing, and when a signer comes
// back later (their email is already on the petition, so they can't sign twice but can still ask for the code).

import React, { useState } from "react";
import { PILOT_APP_CONSENT_TEXT } from "@/lib/pilot/consent";
import { PRACTICE_ONLY_NOTE } from "@/lib/petition/statement";

const HAIR = "rgba(255,255,255,0.18)";

export default function CodeRequest({ email }: { email: string }) {
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/pilot/code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, consent: true }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) setErr(j.error ?? "Something went wrong."); else setMsg(j.message ?? "Check your email for your sign-in code.");
    } catch { setErr("No signal. Try again."); }
    setBusy(false);
  };

  return (
    <div style={{ marginTop: 22, paddingTop: 16, borderTop: `1px solid ${HAIR}` }}>
      <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)" }}>Optional</div>
      <div style={{ fontSize: 17, fontWeight: 700, marginTop: 6 }}>Want to try the app?</div>
      <div style={{ fontSize: 15, lineHeight: 1.5, color: "rgba(255,255,255,0.75)", marginTop: 4 }}>It is optional and free for pilot drivers. We email you a sign-in code and the install link.</div>
      <div style={{ fontSize: 14, lineHeight: 1.5, color: "#fbbf24", marginTop: 8 }}>{PRACTICE_ONLY_NOTE}</div>
      {msg ? (
        <div style={{ marginTop: 12, padding: 14, border: "1px solid rgba(74,222,128,0.5)", background: "#121213" }}>
          <div style={{ fontSize: 15, lineHeight: 1.55 }}>{msg}</div>
          <ol style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 14, lineHeight: 1.6, color: "rgba(255,255,255,0.8)" }}>
            <li>Open the install link in the email and add ProTankr to your phone.</li>
            <li>Sign in with your email and the code.</li>
            <li>Set up and get familiar with the app. Practice only.</li>
          </ol>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 8 }}>If the code expires, request a new one from the sign-in page, or ask again here.</div>
        </div>
      ) : (
        <>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 14, fontSize: 13, lineHeight: 1.45, color: "rgba(255,255,255,0.8)", cursor: "pointer" }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 3, width: 20, height: 20, flexShrink: 0 }} />
            <span>{PILOT_APP_CONSENT_TEXT}</span>
          </label>
          {err && <div style={{ color: "#f87171", fontSize: 14, marginTop: 10 }}>{err}</div>}
          <button type="button" disabled={!consent || busy} aria-busy={busy} onClick={() => void send()} style={{ display: "block", width: "100%", marginTop: 12, padding: "15px 0", background: "#fff", color: "#000", border: "none", fontSize: 15, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", opacity: !consent || busy ? 0.5 : 1 }}>{busy ? "Sending…" : "Email me my sign-in code"}</button>
        </>
      )}
    </div>
  );
}
