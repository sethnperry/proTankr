"use client";
// app/pilot/PilotSignup.tsx
// The signup form and what follows it: sign in on the spot, then install steps, then into the app.

import React, { useState } from "react";

const HAIR = "rgba(255,255,255,0.18)";
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 17, padding: "13px 12px", borderRadius: 0 };
const lab: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)", margin: "14px 0 5px", display: "block" };

export default function PilotSignup({ consentText }: { consentText: string }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", employer: "", truck: "", region: "", localArea: "", note: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) return setErr("Please accept the consent to continue.");
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/pilot/intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, consent: true }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setErr(j.error ?? "Something went wrong."); else setDone(true);
    } catch { setErr("No signal. Try again."); }
    setBusy(false);
  };

  if (done) {
    return (
      <div style={{ padding: 16, border: "1px solid rgba(74,222,128,0.5)", background: "#121213" }}>
        <div style={{ fontSize: 22, fontWeight: 800 }}>Got it. Thanks.</div>
        <div style={{ fontSize: 16, lineHeight: 1.5, color: "rgba(255,255,255,0.8)", marginTop: 8 }}>I'll set you up personally and get in touch. When your account is ready you'll get an email with a sign-in code and steps to put the app on your phone. Questions before then, just ask.</div>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      <label style={lab}>Full name<input style={inp} value={f.name} onChange={set("name")} autoComplete="name" required /></label>
      <label style={lab}>Email<input style={inp} type="email" value={f.email} onChange={set("email")} autoComplete="email" inputMode="email" autoCapitalize="none" required /></label>
      <label style={lab}>Mobile number<input style={inp} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" required /></label>
      <label style={lab}>Company you drive for<input style={inp} value={f.employer} onChange={set("employer")} required /></label>
      <label style={lab}>Truck number<input style={inp} value={f.truck} onChange={set("truck")} /></label>
      <div style={{ display: "flex", gap: 10 }}>
        <label style={{ ...lab, flex: 1 }}>Region<input style={inp} value={f.region} onChange={set("region")} /></label>
        <label style={{ ...lab, flex: 1 }}>Local area<input style={inp} value={f.localArea} onChange={set("localArea")} /></label>
      </div>
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 18, fontSize: 14, lineHeight: 1.45, color: "rgba(255,255,255,0.85)", cursor: "pointer" }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 3, width: 20, height: 20, flexShrink: 0 }} />
        <span>{consentText}</span>
      </label>
      <label style={lab}>Anything you want to ask? (optional)<input style={inp} value={f.note} onChange={set("note")} /></label>
      {err && <div style={{ color: "#f87171", fontSize: 15, marginTop: 12 }}>{err}</div>}
      <button type="submit" disabled={busy || !consent} aria-busy={busy} style={{ width: "100%", marginTop: 16, padding: "17px 0", background: "#fff", color: "#000", border: "none", fontSize: 16, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", opacity: busy || !consent ? 0.5 : 1 }}>
        {busy ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
