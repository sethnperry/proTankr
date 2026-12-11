"use client";
// app/pilot/PetitionForm.tsx
// The petition: the statement, name, company, optional contact, and a drawn signature.

import React, { useState } from "react";
import { SignaturePad } from "@/lib/ui/SignaturePad";
import ProposalModal from "./ProposalModal";
import ShareFlyer from "./ShareFlyer";
import { PRACTICE_ONLY_NOTE } from "@/lib/petition/statement";

// Addresses on the company's own domain: the company can read these, so ask for a personal one instead.
const WORK_EMAIL = /@([a-z0-9-]+\.)*loves\.com$/i;
const HAIR = "rgba(255,255,255,0.18)";
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 17, padding: "13px 12px", borderRadius: 0 };
const lab: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)", margin: "14px 0 5px", display: "block" };

export default function PetitionForm({ statement, notice }: { statement: string; notice: string }) {
  const [f, setF] = useState({ name: "", email: "", shift: "" });
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [proposalOpen, setProposalOpen] = useState(false);

  const pick = (v: "day" | "night") => setF((s) => ({ ...s, shift: v }));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.shift) return setErr("Choose day or night shift.");
    if (!sig) return setErr("Draw your signature.");
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/petition", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, signature: sig }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setErr(j.error ?? "Something went wrong."); else setDone(true);
    } catch { setErr("No signal. Try again."); }
    setBusy(false);
  };

  if (done) {
    return (
      <div style={{ padding: 16, border: "1px solid rgba(74,222,128,0.5)", background: "#121213" }}>
        <div style={{ fontSize: 22, fontWeight: 800 }}>Signed. Thank you.</div>
        <div style={{ fontSize: 15, lineHeight: 1.5, color: "rgba(255,255,255,0.75)", marginTop: 8 }}>We'll email you updates on this initiative.</div>
        <div style={{ marginTop: 22, paddingTop: 16, borderTop: `1px solid ${HAIR}` }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>Send this to other Gemini drivers</div>
          <div style={{ fontSize: 15, lineHeight: 1.5, color: "rgba(255,255,255,0.75)", margin: "4px 0 12px" }}>The more drivers who sign, the stronger it is. Text or share the flyer with the drivers you work with.</div>
          <ShareFlyer />
        </div>
        <div style={{ marginTop: 22, paddingTop: 16, borderTop: `1px solid ${HAIR}` }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)" }}>Optional</div>
          <div style={{ fontSize: 17, fontWeight: 700, marginTop: 6 }}>Want to try the app?</div>
          <div style={{ fontSize: 15, lineHeight: 1.5, color: "rgba(255,255,255,0.75)", marginTop: 4 }}>Install ProTankr on your phone and set up your truck. It is optional and free for pilot drivers.</div>
          <div style={{ fontSize: 14, lineHeight: 1.5, color: "#fbbf24", marginTop: 8 }}>{PRACTICE_ONLY_NOTE}</div>
          <a href="/install" style={{ display: "block", textAlign: "center", marginTop: 12, padding: "15px 0", background: "#fff", color: "#000", fontSize: 15, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", textDecoration: "none" }}>Get the app</a>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      <p style={{ fontSize: 19, lineHeight: 1.5, margin: "0 0 6px", padding: "14px 0", borderTop: `1px solid ${HAIR}`, borderBottom: `1px solid ${HAIR}` }}>{statement}</p>
      <button type="button" onClick={() => setProposalOpen(true)} style={{ background: "transparent", border: "none", color: "#fff", fontSize: 16, fontWeight: 700, textDecoration: "underline", cursor: "pointer", padding: "10px 0 0", textAlign: "left" }}>Read the Driver Payload Pilot Proposal</button>
      <a href="/flyer" style={{ display: "block", color: "rgba(255,255,255,0.75)", fontSize: 15, fontWeight: 600, textDecoration: "underline", padding: "8px 0 0" }}>See the flyer</a>
      <ProposalModal open={proposalOpen} onClose={() => setProposalOpen(false)} />
      <label style={lab}>Full name<input style={inp} value={f.name} onChange={set("name")} autoComplete="name" required /></label>
      <div style={{ ...lab, marginBottom: 8 }}>Shift</div>
      <div style={{ display: "flex", gap: 8 }}>
        {(["day", "night"] as const).map((v) => (
          <button key={v} type="button" onClick={() => pick(v)} aria-pressed={f.shift === v} style={{ flex: 1, padding: "13px 0", fontSize: 15, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", background: f.shift === v ? "#fff" : "transparent", color: f.shift === v ? "#000" : "#fff", border: f.shift === v ? "1px solid #fff" : `1px solid ${HAIR}` }}>{v}</button>
        ))}
      </div>
      <label style={lab}>Personal email (not your work email)<input style={inp} type="email" value={f.email} onChange={set("email")} autoComplete="email" inputMode="email" autoCapitalize="none" required /></label>
      <div style={{ fontSize: 13, lineHeight: 1.45, color: "rgba(255,255,255,0.6)", marginTop: 6 }}>We'll only use this to send you updates on the initiative.</div>
      {WORK_EMAIL.test(f.email.trim()) && <div style={{ fontSize: 14, lineHeight: 1.45, color: "#fbbf24", marginTop: 6 }}>That looks like a work email. The company can read work email, so a personal one is safer.</div>}
      <div style={{ ...lab, marginBottom: 8 }}>Sign here</div>
      <div style={{ border: `1px solid ${HAIR}`, background: "#0a0a0b", padding: 8 }}>
        <SignaturePad onChange={setSig} />
      </div>
      <p style={{ fontSize: 13, lineHeight: 1.5, color: "rgba(255,255,255,0.65)", margin: "14px 0 0" }}>{notice}</p>
      {err && <div style={{ color: "#f87171", fontSize: 15, marginTop: 12 }}>{err}</div>}
      <button type="submit" disabled={busy || !sig} aria-busy={busy} style={{ width: "100%", marginTop: 16, padding: "17px 0", background: "#fff", color: "#000", border: "none", fontSize: 16, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", opacity: busy || !sig ? 0.5 : 1 }}>
        {busy ? "Sending…" : "Sign the petition"}
      </button>
    </form>
  );
}
