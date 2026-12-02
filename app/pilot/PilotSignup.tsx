"use client";
// app/pilot/PilotSignup.tsx
// The signup form and what follows it: sign in on the spot, then install steps, then into the app.

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import InstallGuide from "../components/InstallGuide";

const HAIR = "rgba(255,255,255,0.18)";
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 17, padding: "13px 12px", borderRadius: 0 };
const lab: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)", margin: "14px 0 5px", display: "block" };

export default function PilotSignup({ code, consentText }: { code: string; consentText: string }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", truck: "", region: "", localArea: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<null | { signedIn: boolean; note?: string }>(null);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);

  // Someone already signed in on this phone can attach their own account.
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => { const e = data.user?.email ?? null; if (e) { setSessionEmail(e); setF((s) => ({ ...s, email: s.email || e })); } }).catch(() => {});
  }, []);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) return setErr("Please accept the consent to join.");
    setBusy(true); setErr(null);
    try {
      const sess = (await supabase.auth.getSession()).data.session;
      const res = await fetch("/api/pilot/join", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(sess ? { Authorization: `Bearer ${sess.access_token}` } : {}) },
        body: JSON.stringify({ ...f, code, consent: true }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; tokenHash?: string; signedIn?: boolean; note?: string };
      if (!res.ok) { setErr(j.error ?? "Something went wrong."); setBusy(false); return; }
      if (j.tokenHash) {
        const v = await supabase.auth.verifyOtp({ token_hash: j.tokenHash, type: "magiclink" });
        setDone({ signedIn: !v.error, note: v.error ? "Account created. Sign in with the code we email you." : undefined });
      } else setDone({ signedIn: !!j.signedIn, note: j.note });
    } catch { setErr("No signal. Try again."); }
    setBusy(false);
  };

  if (done) {
    return (
      <div>
        <div style={{ padding: 14, border: "1px solid rgba(74,222,128,0.5)", background: "#121213", marginBottom: 16 }}>
          <div style={{ fontSize: 20, fontWeight: 800 }}>You're in the pilot.</div>
          <div style={{ fontSize: 15, color: "rgba(255,255,255,0.7)", marginTop: 4 }}>{done.note ?? (done.signedIn ? "You're signed in on this phone." : "Sign in with your email to continue.")}</div>
        </div>
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)", marginBottom: 10 }}>Add it to your phone</div>
        <InstallGuide />
        <a href={done.signedIn ? "/planner/home" : "/login"} style={{ display: "block", textAlign: "center", marginTop: 18, padding: "16px 0", background: "#fff", color: "#000", fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", textDecoration: "none" }}>
          {done.signedIn ? "Open the app" : "Sign in"}
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      <label style={lab}>Full name<input style={inp} value={f.name} onChange={set("name")} autoComplete="name" required /></label>
      <label style={lab}>Email<input style={inp} type="email" value={f.email} onChange={set("email")} autoComplete="email" inputMode="email" autoCapitalize="none" required /></label>
      <label style={lab}>Mobile number<input style={inp} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" required /></label>
      <label style={lab}>Truck number<input style={inp} value={f.truck} onChange={set("truck")} /></label>
      <div style={{ display: "flex", gap: 10 }}>
        <label style={{ ...lab, flex: 1 }}>Region<input style={inp} value={f.region} onChange={set("region")} /></label>
        <label style={{ ...lab, flex: 1 }}>Local area<input style={inp} value={f.localArea} onChange={set("localArea")} /></label>
      </div>
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 18, fontSize: 14, lineHeight: 1.45, color: "rgba(255,255,255,0.85)", cursor: "pointer" }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 3, width: 20, height: 20, flexShrink: 0 }} />
        <span>{consentText}</span>
      </label>
      <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginTop: 12 }}>
        No password. After you join you're signed in on this phone, and later you sign in with a code we email you.
        {sessionEmail ? ` You're signed in as ${sessionEmail}; this adds that account to the pilot.` : ""}
      </div>
      {err && <div style={{ color: "#f87171", fontSize: 15, marginTop: 12 }}>{err}</div>}
      <button type="submit" disabled={busy || !consent} aria-busy={busy} style={{ width: "100%", marginTop: 16, padding: "17px 0", background: "#fff", color: "#000", border: "none", fontSize: 16, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", opacity: busy || !consent ? 0.5 : 1 }}>
        {busy ? "Joining…" : "Join the pilot"}
      </button>
    </form>
  );
}
