"use client";
// app/admin/DelayButtonReasons.tsx
//
// The Delay button's reasons, per leg of the trip (before the trip, to the rack, at the rack, to the drop, at the
// drop). Starts as the built-in list; the company can rename, reorder or hide any reason and add its own. Built-in
// reasons can only be hidden, never deleted, because parts of the app key off them (Arm down asks for a lane,
// Truck Down is a moment, not a wait). Past delays keep the words they were logged with.

import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { LEG_LABEL, customCode, isCustomCode, standardLegEdit, type DelayLeg, type LegOverrides, type LegReasonEdit } from "@/lib/trips/delays";

const muted = "rgba(255,255,255,0.5)";
const card: React.CSSProperties = { borderRadius: 2, border: "1px solid rgba(255,255,255,0.10)", background: "rgba(255,255,255,0.03)", padding: 14, marginBottom: 14 };
const input: React.CSSProperties = { padding: "8px 10px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 15 };
const link: React.CSSProperties = { border: "none", background: "transparent", color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0 };
const btn: React.CSSProperties = { padding: "10px 14px", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontWeight: 800, fontSize: 14, cursor: "pointer" };
const LEGS: DelayLeg[] = ["pre_trip", "to_rack", "at_rack", "to_drop", "at_drop"];

export function DelayButtonReasons({ companyId, isAdmin }: { companyId: string; isAdmin: boolean }) {
  const [saved, setSaved] = useState<LegOverrides>({});
  const [draft, setDraft] = useState<Record<string, LegReasonEdit[] | undefined>>({});
  const [open, setOpen] = useState<DelayLeg | null>(null);
  const [adding, setAdding] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const r = await supabase.from("trip_settings").select("delay_button_reasons").eq("company_id", companyId).maybeSingle();
    if (!r.error) setSaved(((r.data as { delay_button_reasons?: LegOverrides | null } | null)?.delay_button_reasons ?? {}) as LegOverrides);
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId]);

  const rowsOf = (leg: DelayLeg): LegReasonEdit[] => draft[leg] ?? saved[leg] ?? standardLegEdit(leg);
  const setRows = (leg: DelayLeg, rows: LegReasonEdit[]) => { setDraft((d) => ({ ...d, [leg]: rows })); setMsg(null); };
  const dirty = (leg: DelayLeg) => draft[leg] !== undefined;
  const isBuiltIn = (leg: DelayLeg, code: string) => standardLegEdit(leg).some((r) => r.code === code);

  const move = (leg: DelayLeg, i: number, dir: -1 | 1) => {
    const rows = [...rowsOf(leg)]; const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    setRows(leg, rows);
  };
  const patch = (leg: DelayLeg, i: number, p: Partial<LegReasonEdit>) => setRows(leg, rowsOf(leg).map((r, k) => (k === i ? { ...r, ...p } : r)));
  const add = (leg: DelayLeg) => {
    const label = adding.trim();
    if (!label) return;
    if (rowsOf(leg).some((r) => r.label.trim().toLowerCase() === label.toLowerCase())) return setMsg({ ok: false, text: "That reason is already in the list." });
    setRows(leg, [...rowsOf(leg), { code: customCode(label), label }]);
    setAdding("");
  };

  const persist = async (next: LegOverrides) => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("trip_settings").upsert({ company_id: companyId, delay_button_reasons: Object.keys(next).length ? next : null }, { onConflict: "company_id" });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: /delay_button_reasons/.test(error.message) ? "This needs the latest database update." : error.message });
    setSaved(next);
    setMsg({ ok: true, text: "Saved. Drivers get it the next time their app refreshes." });
  };
  const save = async (leg: DelayLeg) => {
    const rows = rowsOf(leg).map((r) => ({ ...r, label: r.label.trim() })).filter((r) => r.label);
    if (!rows.some((r) => !r.hidden)) return setMsg({ ok: false, text: "Keep at least one reason showing, or reset to the standard list." });
    // A built-in renamed to something blank can't be saved; a custom one's code follows its words.
    const clean = rows.map((r) => (isCustomCode(r.code) ? { ...r, code: customCode(r.label) } : r));
    await persist({ ...saved, [leg]: clean });
    setDraft((d) => { const { [leg]: _x, ...rest } = d; return rest; });
  };
  const reset = async (leg: DelayLeg) => {
    const { [leg]: _x, ...rest } = saved;
    await persist(rest);
    setDraft((d) => { const { [leg]: _y, ...r2 } = d; return r2; });
  };

  return (
    <div style={card}>
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4, color: "#fff" }}>Delay button reasons</div>
      <div style={{ fontSize: 12, color: muted, marginBottom: 10 }}>
        What a driver can pick when they tap Delay, for each part of the trip. Rename, reorder or hide any of them, and add your own. Standard reasons can only be hidden, not deleted.
        Delays already logged keep the words they were logged with.
      </div>
      {LEGS.map((leg) => {
        const rows = rowsOf(leg);
        const edited = !!saved[leg];
        return (
          <div key={leg} style={{ borderTop: "1px solid rgba(255,255,255,0.08)", padding: "8px 0" }}>
            <button type="button" onClick={() => { setOpen(open === leg ? null : leg); setAdding(""); }} style={{ ...link, width: "100%", display: "flex", justifyContent: "space-between", fontSize: 15, color: "#fff" }}>
              <span>{LEG_LABEL[leg]}{edited ? <span style={{ fontSize: 11, color: muted, marginLeft: 8 }}>edited</span> : null}</span>
              <span style={{ color: muted }}>{rows.filter((r) => !r.hidden).length} {open === leg ? "▴" : "▾"}</span>
            </button>
            {open === leg && (
              <div style={{ marginTop: 8 }}>
                {rows.map((r, i) => (
                  <div key={`${r.code}-${i}`} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 0", opacity: r.hidden ? 0.5 : 1 }}>
                    <input value={r.label} disabled={!isAdmin} onChange={(e) => patch(leg, i, { label: e.target.value })} style={{ ...input, flex: 1, minWidth: 0 }} />
                    <button type="button" disabled={!isAdmin || i === 0} onClick={() => move(leg, i, -1)} aria-label="Move up" style={{ ...link, opacity: i === 0 ? 0.3 : 1 }}>↑</button>
                    <button type="button" disabled={!isAdmin || i === rows.length - 1} onClick={() => move(leg, i, 1)} aria-label="Move down" style={{ ...link, opacity: i === rows.length - 1 ? 0.3 : 1 }}>↓</button>
                    {isBuiltIn(leg, r.code)
                      ? <button type="button" disabled={!isAdmin} onClick={() => patch(leg, i, { hidden: !r.hidden })} style={{ ...link, width: 44 }}>{r.hidden ? "Show" : "Hide"}</button>
                      : <button type="button" disabled={!isAdmin} onClick={() => setRows(leg, rows.filter((_, k) => k !== i))} aria-label="Remove" style={{ ...link, width: 44, color: "#f87171" }}>Delete</button>}
                  </div>
                ))}
                {isAdmin && (
                  <>
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add a reason" style={{ ...input, flex: 1, minWidth: 0 }} />
                      <button type="button" onClick={() => add(leg)} style={{ ...btn, padding: "8px 14px" }}>Add</button>
                    </div>
                    <div style={{ display: "flex", gap: 10, marginTop: 10, alignItems: "center" }}>
                      <button type="button" aria-busy={busy} disabled={busy || !dirty(leg)} onClick={() => void save(leg)} style={{ ...btn, flex: 1, opacity: dirty(leg) ? 1 : 0.5 }}>{busy ? "Saving…" : "Save this list"}</button>
                      {(edited || dirty(leg)) && <button type="button" disabled={busy} onClick={() => void reset(leg)} style={link}>Reset to standard</button>}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
      {msg && <div style={{ color: msg.ok ? "#4ade80" : "#f87171", fontSize: 13, marginTop: 8 }}>{msg.text}</div>}
    </div>
  );
}
