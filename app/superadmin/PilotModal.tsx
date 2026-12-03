"use client";
// app/superadmin/PilotModal.tsx
//
// The pilot organizer's tools: who joined and when they last did anything, the invite link (copy, text, QR) with rotate
// and revoke, the weekly compliance list, and the January-vs-February report (private, or anonymized for the company).
// Owner only: the server checks.

import React, { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { supabase } from "@/lib/supabase/client";
import type { PilotReport, PeriodStats } from "@/lib/pilot/stats";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.14)";
type Tab = "roster" | "intake" | "compliance" | "report";
type Roster = { user_id: string; name: string; joined_at: string; truck_number: string | null; consent_accepted: boolean; lastActivity: string | null };
type Intake = { intake_id: string; name: string; email: string; phone: string; employer: string | null; truck_number: string | null; region: string | null; local_area: string | null; note: string | null; status: "new" | "set_up" | "dismissed"; created_at: string };
type Comp = { weekStarts: string[]; drivers: { userId: string; name: string }[]; rows: { userId: string; weekStart: string; loadsWithoutBol: number; unendedShifts: number; noActivity: boolean }[] };

const btn = (primary = false): React.CSSProperties => ({ padding: "11px 14px", fontSize: 13, fontWeight: 800, letterSpacing: "0.05em", textTransform: "uppercase", cursor: "pointer", border: primary ? "none" : `1px solid ${HAIR}`, background: primary ? "#fff" : "transparent", color: primary ? "#000" : "#fff" });
const card: React.CSSProperties = { border: `1px solid ${HAIR}`, background: "#121213", padding: 12, marginBottom: 8 };
const inp: React.CSSProperties = { background: "#0a0a0b", border: `1px solid ${HAIR}`, color: "#fff", fontSize: 14, padding: 9, borderRadius: 0 };
const fmtDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "never");

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const tok = (await supabase.auth.getSession()).data.session?.access_token;
  const r = await fetch("/api/pilot/admin", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok ?? ""}` }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? "Failed.");
  return j as T;
}

export function PilotModal({ open, onClose, initialTab = "roster" }: { open: boolean; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setTab(initialTab); setErr(null); } }, [open, initialTab]);
  const tabs: [Tab, string][] = [["roster", "Roster"], ["intake", "Intake"], ["compliance", "Weekly"], ["report", "Report"]];
  return (
    <FullscreenModal open={open} title="Driver pilot" onClose={onClose} footer={null}>
      <div style={{ padding: "0 16px 24px" }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          {tabs.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} style={{ ...btn(tab === k), flex: 1, padding: "10px 4px" }}>{l}</button>)}
        </div>
        {err && <div style={{ color: "#f87171", fontSize: 14, marginBottom: 8 }}>{err}</div>}
        {open && tab === "roster" && <RosterTab onErr={setErr} />}
        {open && tab === "intake" && <IntakeTab onErr={setErr} />}
        {open && tab === "compliance" && <ComplianceTab onErr={setErr} />}
        {open && tab === "report" && <ReportTab onErr={setErr} />}
      </div>
    </FullscreenModal>
  );
}

function RosterTab({ onErr }: { onErr: (s: string | null) => void }) {
  const [rows, setRows] = useState<Roster[] | null>(null);
  useEffect(() => { call<{ roster: Roster[] }>({ action: "roster" }).then((r) => setRows(r.roster)).catch((e) => onErr(e.message)); }, [onErr]);
  if (!rows) return <div style={{ color: MUTE }}>Loading…</div>;
  if (!rows.length) return <div style={{ color: MUTE }}>Nobody is set up yet. Intake submissions wait in the Intake tab.</div>;
  return (<>
    <div style={{ fontSize: 13, color: MUTE, marginBottom: 8 }}>{rows.length} driver{rows.length === 1 ? "" : "s"}</div>
    {rows.map((r) => (
      <div key={r.user_id} style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <b style={{ fontSize: 15 }}>{r.name}{r.truck_number ? ` · Truck ${r.truck_number}` : ""}</b>
          <span style={{ fontSize: 12, color: MUTE }}>joined {fmtDay(r.joined_at)}</span>
        </div>
        <div style={{ fontSize: 13, color: MUTE, marginTop: 3 }}>Last activity: {fmtDay(r.lastActivity)}{r.consent_accepted ? "" : " · NO CONSENT ON FILE"}</div>
      </div>
    ))}
  </>);
}

function IntakeTab({ onErr }: { onErr: (s: string | null) => void }) {
  const [rows, setRows] = useState<Intake[] | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const link = (typeof window !== "undefined" ? window.location.origin : "https://protankr.com") + "/pilot";
  const load = useCallback(() => call<{ intake: Intake[] }>({ action: "intake" }).then((r) => setRows(r.intake)).catch((e) => onErr(e.message)), [onErr]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr).catch(() => setQr(null)); }, [link]);
  // Set up = the usual invite to the pilot company (sends the sign-in code and install steps), then the pilot record.
  const setUp = async (r: Intake) => {
    setBusyId(r.intake_id); onErr(null);
    try {
      const { companyId } = await call<{ companyId: string }>({ action: "company" });
      const tok = (await supabase.auth.getSession()).data.session?.access_token;
      const inv = await fetch("/api/admin/invite", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok ?? ""}` }, body: JSON.stringify({ email: r.email, companyId, role: "driver", region: r.region ?? undefined, name: r.name }) });
      if (!inv.ok) throw new Error((await inv.json().catch(() => ({}))).error ?? "The invite failed.");
      await call({ action: "enroll", intakeId: r.intake_id });
      await load();
    } catch (e) { onErr((e as Error).message); }
    setBusyId(null);
  };
  const dismiss = async (r: Intake) => { setBusyId(r.intake_id); try { await call({ action: "dismiss", intakeId: r.intake_id }); await load(); } catch (e) { onErr((e as Error).message); } setBusyId(null); };
  if (!rows) return <div style={{ color: MUTE }}>Loading…</div>;
  const fresh = rows.filter((r) => r.status === "new"), done = rows.filter((r) => r.status !== "new");
  return (<>
    <div style={card}>
      <div style={{ fontSize: 12, color: MUTE }}>The QR on the sell sheet opens</div>
      <div style={{ fontSize: 17, fontWeight: 800, wordBreak: "break-all", margin: "4px 0 8px" }}>{link}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a style={{ ...btn(true), textDecoration: "none" }} href="/pilot-sell-sheet.pdf" target="_blank" rel="noreferrer">Open sell sheet (PDF)</a>
        <button type="button" style={btn()} onClick={() => void navigator.clipboard?.writeText(link)}>Copy link</button>
      </div>
      {qr && <img src={qr} alt="QR code for the pilot page" width={160} height={160} style={{ marginTop: 12, background: "#fff", padding: 6 }} />}
    </div>
    <div style={{ fontSize: 13, color: MUTE, margin: "4px 0 8px" }}>{fresh.length} waiting for you</div>
    {fresh.map((r) => (
      <div key={r.intake_id} style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b style={{ fontSize: 15 }}>{r.name}</b><span style={{ fontSize: 12, color: MUTE }}>{fmtDay(r.created_at)}</span></div>
        <div style={{ fontSize: 13, color: MUTE, marginTop: 3, lineHeight: 1.5 }}>
          {r.employer}{r.truck_number ? ` · Truck ${r.truck_number}` : ""}{r.region || r.local_area ? ` · ${[r.region, r.local_area].filter(Boolean).join(" / ")}` : ""}<br />
          <a href={`tel:${r.phone}`} style={{ color: "#93c5fd" }}>{r.phone}</a> · <a href={`mailto:${r.email}`} style={{ color: "#93c5fd" }}>{r.email}</a>
          {r.note && <><br />“{r.note}”</>}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button type="button" style={{ ...btn(true), flex: 1 }} disabled={busyId === r.intake_id} aria-busy={busyId === r.intake_id} onClick={() => void setUp(r)}>{busyId === r.intake_id ? "Setting up…" : "Set up + send invite"}</button>
          <button type="button" style={btn()} disabled={busyId === r.intake_id} onClick={() => void dismiss(r)}>Dismiss</button>
        </div>
      </div>
    ))}
    {done.length > 0 && <button type="button" style={{ ...btn(), width: "100%" }} onClick={() => setShowDone((v) => !v)}>{showDone ? "Hide" : "Show"} handled ({done.length})</button>}
    {showDone && done.map((r) => <div key={r.intake_id} style={{ fontSize: 13, color: MUTE, marginTop: 6 }}>{r.name} · {r.status === "set_up" ? "set up" : "dismissed"} · {fmtDay(r.created_at)}</div>)}
  </>);
}

function ComplianceTab({ onErr }: { onErr: (s: string | null) => void }) {
  const [d, setD] = useState<Comp | null>(null);
  useEffect(() => { call<Comp>({ action: "compliance" }).then(setD).catch((e) => onErr(e.message)); }, [onErr]);
  if (!d) return <div style={{ color: MUTE }}>Loading…</div>;
  const flagged = d.drivers.map((dr) => ({ dr, rows: d.rows.filter((r) => r.userId === dr.userId) })).filter((x) => x.rows.some((r) => r.loadsWithoutBol || r.unendedShifts || r.noActivity));
  if (!flagged.length) return <div style={{ color: "#4ade80" }}>Nothing to chase in the last 4 weeks.</div>;
  return (<>
    {flagged.map(({ dr, rows }) => (
      <div key={dr.userId} style={card}>
        <b style={{ fontSize: 15 }}>{dr.name}</b>
        {rows.filter((r) => r.loadsWithoutBol || r.unendedShifts || r.noActivity).map((r) => (
          <div key={r.weekStart} style={{ fontSize: 13, color: "#fbbf24", marginTop: 3 }}>
            Week of {fmtDay(r.weekStart)}: {r.noActivity ? "no activity" : [r.loadsWithoutBol ? `${r.loadsWithoutBol} load${r.loadsWithoutBol === 1 ? "" : "s"} without a BOL` : null, r.unendedShifts ? `${r.unendedShifts} shift${r.unendedShifts === 1 ? "" : "s"} never ended` : null].filter(Boolean).join(" · ")}
          </div>
        ))}
      </div>
    ))}
  </>);
}

const pct = (n: number | null) => (n == null ? "—" : `${n}%`);
const num = (n: number | null) => (n == null ? "—" : n.toLocaleString("en-US"));
function StatCol({ title, s }: { title: string; s: PeriodStats }) {
  const rows: [string, string][] = [["Hours (est.)", num(s.hours)], ["Shifts", num(s.shifts)], ["Loads", num(s.loads)], ["BOLs", `${s.bols}${s.bolRate != null ? ` (${s.bolRate}%)` : ""}`], ["Gal / load", num(s.gallonsPerLoad)], ["Gal / hour", num(s.gallonsPerHour)], ["Plan utilization", pct(s.utilPct)]];
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: MUTE, marginBottom: 4 }}>{title}</div>
      {rows.map(([k, v]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "2px 0" }}><span style={{ color: MUTE }}>{k}</span><b>{v}</b></div>)}
      {s.unendedShifts > 0 && <div style={{ fontSize: 12, color: "#fbbf24", marginTop: 3 }}>{s.unendedShifts} shift{s.unendedShifts === 1 ? "" : "s"} never ended (not timed)</div>}
    </div>
  );
}

function ReportTab({ onErr }: { onErr: (s: string | null) => void }) {
  const y = new Date().getFullYear() + (new Date().getMonth() >= 2 ? 1 : 0);
  const [p, setP] = useState({ baseStart: `${y}-01-01`, baseEnd: `${y}-02-01`, afterStart: `${y}-02-01`, afterEnd: `${y}-03-01` });
  const [anon, setAnon] = useState(false);
  const [rep, setRep] = useState<PilotReport | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => { setBusy(true); onErr(null); try { setRep((await call<{ report: PilotReport }>({ action: "report", ...p, anonymous: anon })).report); } catch (e) { onErr((e as Error).message); } setBusy(false); }, [p, anon, onErr]);
  useEffect(() => { void run(); }, [run]);
  const dateIn = (k: keyof typeof p, label: string) => <label style={{ fontSize: 11, color: MUTE, flex: 1 }}>{label}<input type="date" style={{ ...inp, width: "100%", boxSizing: "border-box" }} value={p[k]} onChange={(e) => setP((s) => ({ ...s, [k]: e.target.value }))} /></label>;
  return (<>
    <div style={{ display: "flex", gap: 6 }}>{dateIn("baseStart", "Before: from")}{dateIn("baseEnd", "to (not incl.)")}</div>
    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>{dateIn("afterStart", "After: from")}{dateIn("afterEnd", "to (not incl.)")}</div>
    <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, margin: "10px 0" }}><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> Anonymized view (safe to share with the company)</label>
    <div style={{ fontSize: 12, color: MUTE, marginBottom: 10 }}>Hours are estimates from the app's shift taps; the tracker is payroll truth. Plan utilization replaces recovered gallons, which no longer exist.</div>
    {busy && !rep && <div style={{ color: MUTE }}>Loading…</div>}
    {rep && (<>
      <div style={card}>
        <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 6 }}>Combined · {rep.combined.drivers} drivers ({rep.combined.withBaseline} with a baseline)</div>
        <div style={{ display: "flex", gap: 14 }}><StatCol title="Before" s={rep.combined.base} /><StatCol title="After" s={rep.combined.after} /></div>
      </div>
      {rep.rows.map((r) => (
        <div key={r.userId} style={card}>
          <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 6 }}>{r.label}{!r.hasBaseline ? <span style={{ color: "#fbbf24", fontWeight: 600 }}> · no baseline</span> : null}</div>
          <div style={{ display: "flex", gap: 14 }}>
            {r.hasBaseline ? <StatCol title="Before" s={r.base} /> : <div style={{ flex: 1, fontSize: 13, color: MUTE }}>No January shifts and loads recorded, so no comparison is shown.</div>}
            <StatCol title="After" s={r.after} />
          </div>
        </div>
      ))}
    </>)}
  </>);
}
