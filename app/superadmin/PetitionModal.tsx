"use client";
// app/superadmin/PetitionModal.tsx
//
// ProTankr Dash → Petition (owner only). A working list of signers: edit a name, email or shift; withdraw anyone who
// asks (kept on record, restorable, left off everything printed or exported); copy the emails for updates. When the
// list is final, Print / Save PDF makes the sheet from the active signers only.

import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { SignatureView } from "@/lib/ui/SignaturePad";
import { PrintPortal } from "@/app/planner/trips/PtdDocument";
import { PETITION_COMPANY, PETITION_NOTICE, PETITION_STATEMENT, PETITION_TITLE } from "@/lib/petition/statement";

type Sig = { signature_id: string; name: string; email: string | null; shift: string | null; signature_path: string; statement_text: string; signed_at: string; withdrawn_at: string | null; withdrawn_note: string | null; pilot?: "none" | "pending" | "approved" };
const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
const th: React.CSSProperties = { textAlign: "left", fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", padding: "6px 8px", borderBottom: "2px solid #000" };
const td: React.CSSProperties = { fontSize: 13, padding: "6px 8px", borderBottom: "1px solid #ccc", verticalAlign: "middle" };
const HAIR = "rgba(255,255,255,0.14)";
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 15, padding: "10px 10px", borderRadius: 0 };
const smallBtn = (primary = false, danger = false): React.CSSProperties => ({
  padding: "9px 12px", fontSize: 13, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", cursor: "pointer",
  background: primary ? "#fff" : "transparent", color: primary ? "#000" : danger ? "#f87171" : "#fff", border: primary ? "none" : `1px solid ${danger ? "rgba(248,113,113,0.5)" : "rgba(255,255,255,0.3)"}`,
});

/** The printed sheet: white, active signers only, numbered in sign order. */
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

async function call(method: "GET" | "POST", body?: Record<string, unknown>) {
  const tok = (await supabase.auth.getSession()).data.session?.access_token;
  const res = await fetch("/api/petition/admin", { method, headers: { Authorization: `Bearer ${tok ?? ""}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => ({}))) as { error?: string; signatures?: Sig[] };
  if (!res.ok) throw new Error(j.error ?? "Something went wrong.");
  return j;
}

function Row({ r, onChanged, onErr }: { r: Sig; onChanged: () => Promise<void>; onErr: (m: string | null) => void }) {
  const [mode, setMode] = useState<"view" | "edit" | "withdraw">("view");
  const [d, setD] = useState({ name: r.name, email: r.email ?? "", shift: r.shift ?? "" });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (body: Record<string, unknown>) => {
    setBusy(true); onErr(null);
    try { await call("POST", { id: r.signature_id, ...body }); await onChanged(); setMode("view"); } catch (e) { onErr((e as Error).message); }
    setBusy(false);
  };
  const withdrawn = !!r.withdrawn_at;
  return (
    <div style={{ border: `1px solid ${HAIR}`, padding: 12, marginBottom: 8, opacity: withdrawn ? 0.65 : 1 }}>
      {mode === "edit" ? (
        <div style={{ display: "grid", gap: 8 }}>
          <input style={inp} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Name" />
          <input style={inp} value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} placeholder="Email" inputMode="email" autoCapitalize="none" />
          <div style={{ display: "flex", gap: 8 }}>
            {(["day", "night"] as const).map((v) => <button key={v} type="button" onClick={() => setD({ ...d, shift: d.shift === v ? "" : v })} style={{ ...smallBtn(d.shift === v), flex: 1 }}>{v}</button>)}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={busy} onClick={() => void run({ action: "update", ...d })} style={{ ...smallBtn(true), flex: 1 }}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" disabled={busy} onClick={() => { setMode("view"); setD({ name: r.name, email: r.email ?? "", shift: r.shift ?? "" }); }} style={smallBtn()}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{r.name}</div>
              <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", wordBreak: "break-all" }}>{r.email ?? "no email"}</div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 2 }}>{r.shift ?? "shift not set"} · signed {fmt(r.signed_at)}</div>
            </div>
            <div style={{ width: 92, flexShrink: 0, background: "#fff", color: "#000", padding: 2, alignSelf: "flex-start" }}><SignatureView path={r.signature_path} height={34} /></div>
          </div>
          {!withdrawn && r.pilot === "pending" && <div style={{ fontSize: 13, color: "#fbbf24", marginTop: 6 }}>Asked for the app. Waiting for your approval.</div>}
          {!withdrawn && r.pilot === "approved" && <div style={{ fontSize: 13, color: "#4ade80", marginTop: 6 }}>App: approved, in Gemini.</div>}
          {withdrawn && <div style={{ fontSize: 13, color: "#fbbf24", marginTop: 6 }}>Withdrawn {fmt(r.withdrawn_at!)}{r.withdrawn_note ? ` · ${r.withdrawn_note}` : ""}</div>}
          {mode === "withdraw" ? (
            <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
              <div style={{ fontSize: 14 }}>Take {r.name} off the list? They stay on record and can be restored.</div>
              <input style={inp} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional), e.g. asked to be removed" />
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" disabled={busy} onClick={() => void run({ action: "withdraw", note })} style={{ ...smallBtn(false, true), flex: 1 }}>{busy ? "Working…" : "Withdraw"}</button>
                <button type="button" disabled={busy} onClick={() => setMode("view")} style={smallBtn()}>Keep</button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              {withdrawn
                ? <button type="button" disabled={busy} onClick={() => void run({ action: "restore" })} style={smallBtn(true)}>{busy ? "Working…" : "Restore"}</button>
                : <>
                    {r.pilot === "pending" && <button type="button" disabled={busy} onClick={() => void run({ action: "approve" })} style={smallBtn(true)}>{busy ? "Working…" : "Approve"}</button>}
                    <button type="button" onClick={() => setMode("edit")} style={smallBtn()}>Edit</button>
                    <button type="button" onClick={() => setMode("withdraw")} style={smallBtn(false, true)}>Withdraw</button>
                  </>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function PetitionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<Sig[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showGone, setShowGone] = useState(false);
  const [preview, setPreview] = useState(false);

  const load = useCallback(async () => { try { setRows((await call("GET")).signatures ?? []); } catch (e) { setErr((e as Error).message); } }, []);
  useEffect(() => { if (open) { setRows(null); setErr(null); void load(); } }, [open, load]);

  const active = (rows ?? []).filter((r) => !r.withdrawn_at);
  const gone = (rows ?? []).filter((r) => r.withdrawn_at);
  const copyEmails = async () => {
    const list = Array.from(new Set(active.map((r) => r.email).filter(Boolean) as string[])).join(", ");
    try { await navigator.clipboard.writeText(list); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt("Copy these emails", list); }
  };

  return (
    <FullscreenModal open={open} onClose={onClose} title="Petition"
      footer={<div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={!active.length} onClick={() => window.print()} style={{ flex: 1, padding: "15px 0", background: "#fff", color: "#000", border: "none", fontSize: 15, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", opacity: active.length ? 1 : 0.4 }}>Print / Save PDF</button>
        <button type="button" disabled={!active.length} onClick={() => downloadCsv(active)} style={{ flex: 1, padding: "15px 0", background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.3)", fontSize: 15, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", opacity: active.length ? 1 : 0.4 }}>CSV</button>
      </div>}>
      {err && <div style={{ color: "#f87171", fontSize: 14, marginBottom: 10 }}>{err}</div>}
      {!rows && !err && <div style={{ color: "rgba(255,255,255,0.6)" }}>Loading…</div>}
      {rows && (
        <>
          <div style={{ fontSize: 15, color: "rgba(255,255,255,0.85)", lineHeight: 1.45 }}>{PETITION_STATEMENT}</div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", margin: "6px 0 12px" }}>
            {active.length} signature{active.length === 1 ? "" : "s"} ({shiftCounts(active).day} day, {shiftCounts(active).night} night){gone.length ? ` · ${gone.length} withdrawn` : ""}{active.filter((r) => r.pilot === "pending").length ? ` · ${active.filter((r) => r.pilot === "pending").length} waiting for approval` : ""}. Petition link: protankr.com/pilot. The PDF and CSV include active signers only.
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            <button type="button" disabled={!active.length} onClick={() => void copyEmails()} style={smallBtn()}>{copied ? "Copied" : "Copy all emails (BCC)"}</button>
            <button type="button" onClick={() => setPreview((v) => !v)} style={smallBtn()}>{preview ? "Hide sheet preview" : "Preview the sheet"}</button>
          </div>
          {preview && <div style={{ overflowX: "auto", background: "#fff", padding: 8, marginBottom: 14 }}><Sheet rows={active} /></div>}
          {active.length === 0 && <div style={{ color: "rgba(255,255,255,0.6)", marginBottom: 12 }}>No active signatures.</div>}
          {active.map((r) => <Row key={r.signature_id} r={r} onChanged={load} onErr={setErr} />)}
          {gone.length > 0 && (
            <>
              <button type="button" onClick={() => setShowGone((v) => !v)} style={{ ...smallBtn(), marginTop: 6, marginBottom: 10 }}>{showGone ? "Hide" : "Show"} withdrawn ({gone.length})</button>
              {showGone && gone.map((r) => <Row key={r.signature_id} r={r} onChanged={load} onErr={setErr} />)}
            </>
          )}
          <PrintPortal><Sheet rows={active} /></PrintPortal>
        </>
      )}
    </FullscreenModal>
  );
}
