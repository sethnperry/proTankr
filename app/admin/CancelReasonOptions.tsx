"use client";
// app/admin/CancelReasonOptions.tsx
//
// The reasons a driver can give when cancelling a load. Starts as the built-in list; the company can rename,
// reorder or hide any reason, add its own, and choose which ones are the big one-tap buttons (up to six).
// Built-in reasons can only be hidden, never deleted. A terminal issue turned off above (Out of Allocation, Out of
// Product, Long Line, Terminal Issue) is also left out of this list. Past cancels keep their reasons.

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { MAX_QUICK, customCancelCode, isCustomCancelCode, setCancelReasonConfig, standardCancelEdit, type CancelReasonEdit } from "@/lib/trips/cancelReasons";

const muted = "rgba(255,255,255,0.5)";
const card: React.CSSProperties = { borderRadius: 2, border: "1px solid rgba(255,255,255,0.10)", background: "rgba(255,255,255,0.03)", padding: 14, marginBottom: 14 };
const input: React.CSSProperties = { padding: "8px 10px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 15 };
const link: React.CSSProperties = { border: "none", background: "transparent", color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0 };
const btn: React.CSSProperties = { padding: "10px 14px", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontWeight: 800, fontSize: 14, cursor: "pointer" };

export function CancelReasonOptions({ companyId, isAdmin }: { companyId: string; isAdmin: boolean }) {
  const [saved, setSaved] = useState<CancelReasonEdit[] | null>(null);
  const [draft, setDraft] = useState<CancelReasonEdit[] | null>(null);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void supabase.from("trip_settings").select("cancel_reasons_config").eq("company_id", companyId).maybeSingle().then(({ data, error }) => {
      if (!error) setSaved(((data as { cancel_reasons_config?: CancelReasonEdit[] | null } | null)?.cancel_reasons_config ?? null));
    });
  }, [companyId]);

  const rows = draft ?? saved ?? standardCancelEdit();
  const quickCount = rows.filter((r) => r.quick && !r.hidden).length;
  const isBuiltIn = (code: string) => standardCancelEdit().some((r) => r.code === code);
  const setRows = (next: CancelReasonEdit[]) => { setDraft(next); setMsg(null); };
  const patch = (i: number, p: Partial<CancelReasonEdit>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= rows.length) return;
    const next = [...rows]; [next[i], next[j]] = [next[j], next[i]]; setRows(next);
  };
  const add = () => {
    const label = adding.trim();
    if (!label) return;
    if (rows.some((r) => r.label.trim().toLowerCase() === label.toLowerCase())) return setMsg({ ok: false, text: "That reason is already in the list." });
    setRows([...rows, { code: customCancelCode(label), label, quick: false }]);
    setAdding("");
  };
  const toggleQuick = (i: number) => {
    if (!rows[i].quick && quickCount >= MAX_QUICK) return setMsg({ ok: false, text: `Up to ${MAX_QUICK} big buttons. Turn one off first.` });
    patch(i, { quick: !rows[i].quick });
  };

  const persist = async (value: CancelReasonEdit[] | null) => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("trip_settings").upsert({ company_id: companyId, cancel_reasons_config: value }, { onConflict: "company_id" });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: /cancel_reasons_config/.test(error.message) ? "This needs the latest database update." : error.message });
    setSaved(value); setDraft(null); setCancelReasonConfig(value);
    setMsg({ ok: true, text: "Saved. Drivers get it the next time their app refreshes." });
  };
  const save = async () => {
    const clean = rows.map((r) => ({ ...r, label: r.label.trim() })).filter((r) => r.label)
      .map((r) => (isCustomCancelCode(r.code) ? { ...r, code: customCancelCode(r.label) } : r));
    if (!clean.some((r) => !r.hidden)) return setMsg({ ok: false, text: "Keep at least one reason showing, or reset to the standard list." });
    await persist(clean);
  };

  return (
    <div style={card}>
      <button type="button" onClick={() => setOpen((v) => !v)} style={{ ...link, width: "100%", display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 800, color: "#fff" }}>
        <span>Cancel load reasons{saved ? <span style={{ fontSize: 11, color: muted, marginLeft: 8, fontWeight: 600 }}>edited</span> : null}</span>
        <span style={{ color: muted }}>{rows.filter((r) => !r.hidden).length} {open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, color: muted, marginBottom: 8 }}>
            What a driver can pick when cancelling a load. ★ marks the big one-tap buttons (up to {MAX_QUICK}, in this order); the rest are behind &quot;More reasons&quot;.
            Standard reasons can only be hidden. A terminal issue turned off above is also left out. Past cancels keep their reasons.
          </div>
          {rows.map((r, i) => (
            <div key={`${r.code}-${i}`} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 0", opacity: r.hidden ? 0.5 : 1 }}>
              <button type="button" disabled={!isAdmin || !!r.hidden} onClick={() => toggleQuick(i)} aria-pressed={!!r.quick} aria-label="Big button" style={{ ...link, fontSize: 18, color: r.quick ? "#fbbf24" : "rgba(255,255,255,0.3)", width: 22 }}>{r.quick ? "★" : "☆"}</button>
              <input value={r.label} disabled={!isAdmin} onChange={(e) => patch(i, { label: e.target.value })} style={{ ...input, flex: 1, minWidth: 0 }} />
              <button type="button" disabled={!isAdmin || i === 0} onClick={() => move(i, -1)} aria-label="Move up" style={{ ...link, opacity: i === 0 ? 0.3 : 1 }}>↑</button>
              <button type="button" disabled={!isAdmin || i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Move down" style={{ ...link, opacity: i === rows.length - 1 ? 0.3 : 1 }}>↓</button>
              {isBuiltIn(r.code)
                ? <button type="button" disabled={!isAdmin} onClick={() => patch(i, { hidden: !r.hidden, quick: r.hidden ? r.quick : false })} style={{ ...link, width: 44 }}>{r.hidden ? "Show" : "Hide"}</button>
                : <button type="button" disabled={!isAdmin} onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label="Remove" style={{ ...link, width: 44, color: "#f87171" }}>Delete</button>}
            </div>
          ))}
          {isAdmin && (
            <>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add a reason" style={{ ...input, flex: 1, minWidth: 0 }} />
                <button type="button" onClick={add} style={{ ...btn, padding: "8px 14px" }}>Add</button>
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 10, alignItems: "center" }}>
                <button type="button" aria-busy={busy} disabled={busy || !draft} onClick={() => void save()} style={{ ...btn, flex: 1, opacity: draft ? 1 : 0.5 }}>{busy ? "Saving…" : "Save this list"}</button>
                {(saved || draft) && <button type="button" disabled={busy} onClick={() => (saved ? void persist(null) : setDraft(null))} style={link}>Reset to standard</button>}
              </div>
            </>
          )}
          {msg && <div style={{ color: msg.ok ? "#4ade80" : "#f87171", fontSize: 13, marginTop: 8 }}>{msg.text}</div>}
        </div>
      )}
    </div>
  );
}
