"use client";
// app/pilot/ProposalModal.tsx
// The full Driver Payload Pilot Proposal in a full-screen pop-out, so a driver can read what the petition supports
// without leaving the page. Same text as the PDF, which is offered for download.

import React, { useEffect } from "react";
import {
  ADDENDUM_FORMULA, ADDENDUM_NOTES, ADDENDUM_ROWS, AGREEMENT, AGREEMENT_INTRO, PROPOSAL_ASK, PROPOSAL_BULLETS,
  PROPOSAL_INTRO, PROPOSAL_MEMO, PROPOSAL_PDF, PROPOSAL_SUBTITLE, PROPOSAL_TITLE,
} from "@/lib/petition/proposal";

const HAIR = "rgba(255,255,255,0.14)";
const p: React.CSSProperties = { fontSize: 15, lineHeight: 1.55, margin: "0 0 12px", color: "rgba(255,255,255,0.9)" };
const h2: React.CSSProperties = { fontSize: 13, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)", margin: "26px 0 8px" };

export default function ProposalModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", key); };
  }, [open, onClose]);
  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label={PROPOSAL_TITLE} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#0b0b0b", color: "#fff", display: "flex", flexDirection: "column", fontFamily: "Outfit, system-ui, sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: `1px solid ${HAIR}` }}>
        <button type="button" onClick={onClose} style={{ background: "transparent", border: "none", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", padding: "6px 0" }}>Close</button>
        <a href={PROPOSAL_PDF} target="_blank" rel="noopener" style={{ color: "rgba(255,255,255,0.75)", fontSize: 14, fontWeight: 700, textDecoration: "underline" }}>Download PDF</a>
      </div>
      <div style={{ flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch" }}>
        <div style={{ maxWidth: 680, margin: "0 auto", padding: "22px 18px 60px" }}>
          <h2 style={{ fontSize: 28, lineHeight: 1.15, margin: 0, textTransform: "none", letterSpacing: 0, color: "#fff" }}>{PROPOSAL_TITLE}</h2>
          <div style={{ fontSize: 16, color: "rgba(255,255,255,0.7)", margin: "6px 0 18px" }}>{PROPOSAL_SUBTITLE}</div>
          <div style={{ border: `1px solid ${HAIR}`, padding: "10px 12px", marginBottom: 18 }}>
            {PROPOSAL_MEMO.map(([k, v]) => (
              <div key={k} style={{ display: "flex", gap: 12, fontSize: 14, lineHeight: 1.5, padding: "3px 0" }}>
                <div style={{ width: 44, flexShrink: 0, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 12, color: "rgba(255,255,255,0.55)", paddingTop: 2 }}>{k}</div>
                <div>{v}</div>
              </div>
            ))}
          </div>
          {PROPOSAL_INTRO.map((t, i) => <p key={i} style={p}>{t}</p>)}
          <ul style={{ paddingLeft: 22, margin: "0 0 12px", listStyle: "disc" }}>
            {PROPOSAL_BULLETS.map(([b, t]) => <li key={b} style={{ ...p, marginBottom: 8 }}><b>{b}</b> {t}</li>)}
          </ul>
          {PROPOSAL_ASK.map((t, i) => {
            const lead = t.startsWith("Why we ask for more pay.") ? "Why we ask for more pay." : null;
            return <p key={i} style={p}>{lead ? <><b>{lead}</b>{t.slice(lead.length)}</> : t}</p>;
          })}

          <h2 style={h2}>Terms of the pilot</h2>
          <p style={p}>{AGREEMENT_INTRO}</p>
          {AGREEMENT.map((s) => (
            <div key={s.n}>
              <div style={{ fontSize: 17, fontWeight: 800, margin: "18px 0 6px" }}>{s.n}. {s.title}</div>
              {s.clauses.map((c) => (
                <div key={c.n} style={{ display: "flex", gap: 10, marginBottom: 8 }}>
                  <div style={{ width: 38, flexShrink: 0, fontSize: 14, color: "rgba(255,255,255,0.55)", paddingTop: 1 }}>{c.n}</div>
                  <div style={{ fontSize: 15, lineHeight: 1.55, color: "rgba(255,255,255,0.9)" }}>{c.lead ? <b>{c.lead} </b> : null}{c.t}</div>
                </div>
              ))}
            </div>
          ))}

          <h2 style={h2}>Addendum A: Product floors</h2>
          <p style={{ ...p, fontSize: 14 }}>{ADDENDUM_FORMULA}</p>
          <div style={{ overflowX: "auto", border: `1px solid ${HAIR}` }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>{["Product", "Min API / SG", "Lb / gal", "Floor (net gal)"].map((h, i) => (
                  <th key={h} style={{ textAlign: i > 0 ? "right" : "left", padding: "8px 10px", fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)", borderBottom: `1px solid ${HAIR}` }}>{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {ADDENDUM_ROWS.map((r) => (
                  <tr key={r[0]}>
                    <td style={{ padding: "8px 10px", borderBottom: `1px solid ${HAIR}` }}><div style={{ fontWeight: 700 }}>{r[0]}</div>{r[1] && <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", marginTop: 2 }}>{r[1]}</div>}</td>
                    <td style={{ padding: "8px 10px", borderBottom: `1px solid ${HAIR}`, textAlign: "right" }}>{r[2]}</td>
                    <td style={{ padding: "8px 10px", borderBottom: `1px solid ${HAIR}`, textAlign: "right" }}>{r[3]}</td>
                    <td style={{ padding: "8px 10px", borderBottom: `1px solid ${HAIR}`, textAlign: "right", fontWeight: 800 }}>{r[4]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ ...p, fontSize: 14, marginTop: 12 }}>{ADDENDUM_NOTES}</p>
          <button type="button" onClick={onClose} style={{ width: "100%", marginTop: 18, padding: "15px 0", background: "#fff", color: "#000", border: "none", fontSize: 15, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer" }}>Back to the petition</button>
        </div>
      </div>
    </div>
  );
}
