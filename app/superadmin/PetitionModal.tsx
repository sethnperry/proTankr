"use client";
// app/admin/PetitionModal.tsx
//
// ProTankr Dash → Petition (owner only). The signatures on screen, and a print-ready sheet: Print / Save PDF opens the
// phone or browser print dialog, where "Save as PDF" makes the file. The sheet is white with the statement at the top.

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { SignatureView } from "@/lib/ui/SignaturePad";
import { PrintPortal } from "@/app/planner/trips/PtdDocument";
import { PETITION_COMPANY, PETITION_NOTICE, PETITION_STATEMENT, PETITION_TITLE } from "@/lib/petition/statement";

type Sig = { signature_id: string; name: string; email: string | null; shift: string | null; signature_path: string; statement_text: string; signed_at: string };
const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
const th: React.CSSProperties = { textAlign: "left", fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", padding: "6px 8px", borderBottom: "2px solid #000" };
const td: React.CSSProperties = { fontSize: 13, padding: "6px 8px", borderBottom: "1px solid #ccc", verticalAlign: "middle" };

function Sheet({ rows }: { rows: Sig[] }) {
  return (
    <div style={{ background: "#fff", color: "#000", fontFamily: "Arial, Helvetica, sans-serif", padding: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "#444" }}>{PETITION_COMPANY}</div>
      <div style={{ fontSize: 22, fontWeight: 800 }}>{PETITION_TITLE}</div>
      <div style={{ fontSize: 15, margin: "8px 0 4px", lineHeight: 1.45 }}>{PETITION_STATEMENT}</div>
      <div style={{ fontSize: 12, color: "#444", marginBottom: 12 }}>{rows.length} signature{rows.length === 1 ? "" : "s"} ({shiftCounts(rows).day} day, {shiftCounts(rows).night} night) · printed {fmt(new Date().toISOString())}</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><th style={{ ...th, width: 28 }}>#</th><th style={th}>Name</th><th style={th}>Email</th><th style={th}>Shift</th><th style={th}>Date</th><th style={{ ...th, width: 130 }}>Signature</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.signature_id} style={{ pageBreakInside: "avoid" }}>
              <td style={td}>{i + 1}</td><td style={td}>{r.name}</td><td style={td}>{r.email ?? ""}</td><td style={td}>{r.shift ?? ""}</td><td style={td}>{fmt(r.signed_at)}</td>
              <td style={{ ...td, color: "#000" }}><SignatureView path={r.signature_path} height={38} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ fontSize: 11, color: "#555", marginTop: 12 }}>{PETITION_NOTICE}</div>
    </div>
  );
}

const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
function downloadCsv(rows: Sig[]) {
  const lines = ["number,name,shift,email,signed_at", ...rows.map((r, i) => [String(i + 1), r.name, r.shift ?? "", r.email ?? "", r.signed_at].map(csvCell).join(","))];
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `petition_${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
}

const shiftCounts = (rows: Sig[]) => ({ day: rows.filter((r) => r.shift === "day").length, night: rows.filter((r) => r.shift === "night").length });

export default function PetitionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<Sig[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyEmails = async (rows: Sig[]) => {
    const list = Array.from(new Set(rows.map((r) => r.email).filter(Boolean) as string[])).join(", ");
    try { await navigator.clipboard.writeText(list); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt("Copy these emails", list); }
  };
  useEffect(() => {
    if (!open) return;
    let alive = true; setRows(null); setErr(null);
    void (async () => {
      const tok = (await supabase.auth.getSession()).data.session?.access_token;
      const res = await fetch("/api/petition/admin", { headers: { Authorization: `Bearer ${tok ?? ""}` } });
      const j = (await res.json().catch(() => ({}))) as { signatures?: Sig[]; error?: string };
      if (!alive) return;
      if (!res.ok) setErr(j.error ?? "Couldn't load."); else setRows(j.signatures ?? []);
    })();
    return () => { alive = false; };
  }, [open]);

  return (
    <FullscreenModal open={open} onClose={onClose} title="Petition"
      footer={<div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={!rows?.length} onClick={() => window.print()} style={{ flex: 1, padding: "15px 0", background: "#fff", color: "#000", border: "none", fontSize: 15, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", opacity: rows?.length ? 1 : 0.4 }}>Print / Save PDF</button>
        <button type="button" disabled={!rows?.length} onClick={() => rows && downloadCsv(rows)} style={{ flex: 1, padding: "15px 0", background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.3)", fontSize: 15, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", opacity: rows?.length ? 1 : 0.4 }}>CSV</button>
      </div>}>
      {err && <div style={{ color: "#f87171", fontSize: 14 }}>{err}</div>}
      {!err && rows === null && <div style={{ color: "rgba(255,255,255,0.6)" }}>Loading…</div>}
      {rows && (
        <>
          <div style={{ fontSize: 15, color: "rgba(255,255,255,0.85)", lineHeight: 1.45 }}>{PETITION_STATEMENT}</div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", margin: "6px 0 14px" }}>{rows.length} signature{rows.length === 1 ? "" : "s"} ({shiftCounts(rows).day} day, {shiftCounts(rows).night} night). Petition link: protankr.com/pilot</div>
          <button type="button" disabled={!rows.length} onClick={() => void copyEmails(rows)} style={{ marginBottom: 12, padding: "10px 14px", background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.3)", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: rows.length ? 1 : 0.4 }}>{copied ? "Copied" : "Copy all emails (to paste in BCC)"}</button>
          {rows.length === 0 && <div style={{ color: "rgba(255,255,255,0.6)" }}>No signatures yet.</div>}
          <div style={{ overflowX: "auto", background: "#fff", padding: 8 }}><Sheet rows={rows} /></div>
          <PrintPortal><Sheet rows={rows} /></PrintPortal>
        </>
      )}
    </FullscreenModal>
  );
}
