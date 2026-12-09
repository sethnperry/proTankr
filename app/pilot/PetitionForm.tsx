"use client";
// app/pilot/PetitionForm.tsx
// The petition: the statement, name, company, optional contact, and a drawn signature.

import React, { useState } from "react";
import { SignaturePad } from "@/lib/ui/SignaturePad";

const HAIR = "rgba(255,255,255,0.18)";
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 17, padding: "13px 12px", borderRadius: 0 };
const lab: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)", margin: "14px 0 5px", display: "block" };

export default function PetitionForm({ statement }: { statement: string }) {
  const [f, setF] = useState({ name: "", employer: "", phone: "", email: "" });
  const [sig, setSig] = useState<string | null>(null);
  const [padKey, setPadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sig) return setErr("Draw your signature.");
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/petition", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, signature: sig }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setErr(j.error ?? "Something went wrong."); else setDone(true);
    } catch { setErr("No signal. Try again."); }
    setBusy(false);
  };
  const another = () => { setF({ name: "", employer: "", phone: "", email: "" }); setSig(null); setPadKey((k) => k + 1); setDone(false); };

  if (done) {
    return (
      <div style={{ padding: 16, border: "1px solid rgba(74,222,128,0.5)", background: "#121213" }}>
        <div style={{ fontSize: 22, fontWeight: 800 }}>Signed. Thank you.</div>
        <button type="button" onClick={another} style={{ marginTop: 14, background: "transparent", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 15, fontWeight: 700, padding: "11px 14px", cursor: "pointer" }}>Sign for another driver</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      <p style={{ fontSize: 19, lineHeight: 1.5, margin: "0 0 6px", padding: "14px 0", borderTop: `1px solid ${HAIR}`, borderBottom: `1px solid ${HAIR}` }}>{statement}</p>
      <label style={lab}>Full name<input style={inp} value={f.name} onChange={set("name")} autoComplete="name" required /></label>
      <label style={lab}>Company you drive for<input style={inp} value={f.employer} onChange={set("employer")} required /></label>
      <label style={lab}>Mobile number (optional)<input style={inp} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" /></label>
      <label style={lab}>Email (optional)<input style={inp} type="email" value={f.email} onChange={set("email")} autoComplete="email" inputMode="email" autoCapitalize="none" /></label>
      <div style={{ ...lab, marginBottom: 8 }}>Sign here</div>
      <div style={{ border: `1px solid ${HAIR}`, background: "#0a0a0b", padding: 8 }}>
        <SignaturePad key={padKey} onChange={setSig} />
      </div>
      {err && <div style={{ color: "#f87171", fontSize: 15, marginTop: 12 }}>{err}</div>}
      <button type="submit" disabled={busy || !sig} aria-busy={busy} style={{ width: "100%", marginTop: 16, padding: "17px 0", background: "#fff", color: "#000", border: "none", fontSize: 16, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", opacity: busy || !sig ? 0.5 : 1 }}>
        {busy ? "Sending…" : "Sign the petition"}
      </button>
    </form>
  );
}
