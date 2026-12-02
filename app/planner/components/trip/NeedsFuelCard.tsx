"use client";
// app/planner/components/trip/NeedsFuelCard.tsx
//
// "Also at this stop": the generators, boats and equipment dispatch (or the customer, later) flagged as needing fuel, plus
// anything the driver adds on the spot. Each one is fueled (pick the compartment it comes from and the gallons), skipped
// (kept on the list, or removed from it), or left alone. Presentational: the delivery screen owns the state and does the
// bookkeeping, so these gallons move through the same tank and split machinery as every other drop.

import React, { useState } from "react";
import type { ReceptacleKind } from "@/lib/trips/types";
import { CAPS, FIELD_SM, HAIR, MUTE } from "./deliveryUi";

export type UnitRow = { tank: string; label: string | null; kind: ReceptacleKind; productId: string | null; note: string | null; requestedGallons: number | null; added: boolean };
export type CompChoice = { id: string; n: number; code: string; gross: number; ok: boolean };

const KINDS: { v: ReceptacleKind; l: string }[] = [{ v: "generator", l: "Generator" }, { v: "boat", l: "Boat" }, { v: "equipment", l: "Equipment" }, { v: "trailer", l: "Trailer" }, { v: "tank", l: "Tank" }, { v: "other", l: "Other" }];

export function NeedsFuelCard({ units, comps, fueled, skipped, onFuel, onUndo, onSkip, onUnskip, onToggleClear, onAdd }: {
  units: UnitRow[];
  comps: CompChoice[];
  /** Gallons already going into this unit (0 when none). */
  fueled: (tank: string) => number;
  skipped: Record<string, { clear: boolean }>;
  onFuel: (compId: string, tank: string, gallons: number) => string | null;
  onUndo: (tank: string) => void;
  onSkip: (tank: string) => void;
  onUnskip: (tank: string) => void;
  onToggleClear: (tank: string) => void;
  onAdd: (name: string, kind: ReceptacleKind) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [comp, setComp] = useState<string>("");
  const [gal, setGal] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ReceptacleKind>("equipment");
  const pill = (on: boolean): React.CSSProperties => ({ border: `1px solid ${on ? "#fff" : HAIR}`, background: on ? "#fff" : "transparent", color: on ? "#000" : "#fff", padding: "8px 11px", fontSize: 12, fontWeight: 800, cursor: "pointer" });
  const start = (u: UnitRow) => {
    const first = comps.find((c) => c.ok && (!u.productId || c.ok)) ?? comps[0];
    setOpen(u.tank); setComp(first?.id ?? ""); setGal(u.requestedGallons ? String(Math.round(u.requestedGallons)) : ""); setErr(null);
  };
  const add = () => {
    if (!name.trim()) return;
    onAdd(name.trim(), kind); setName(""); setAdding(false);
  };
  return (
    <div style={{ border: `1px solid ${HAIR}`, background: "#0a0a0b", padding: 12, marginBottom: 10 }}>
      <div style={{ ...CAPS, color: MUTE, marginBottom: 8 }}>Also at this stop</div>
      {units.length === 0 && <div style={{ fontSize: 13, color: MUTE, marginBottom: 8 }}>Nothing flagged. Add anything the customer asks you to fill.</div>}
      {units.map((u) => {
        const g = fueled(u.tank), sk = skipped[u.tank];
        const title = [u.label || u.tank, u.kind !== "tank" ? `(${u.kind})` : null].filter(Boolean).join(" ");
        return (
          <div key={u.tank} style={{ padding: "10px 0", borderTop: `1px solid ${HAIR}` }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontWeight: 800, fontSize: 15, flex: 1, minWidth: 0 }}>{title}</span>
              {u.added && <span style={{ fontSize: 11, color: "#fbbf24", fontWeight: 800 }}>ADDED</span>}
              {g > 0 && <span style={{ fontSize: 13, color: "#4ade80", fontWeight: 800 }}>{Math.round(g).toLocaleString("en-US")} gal ✓</span>}
              {sk && <span style={{ fontSize: 12, color: MUTE, fontWeight: 800 }}>SKIPPED</span>}
            </div>
            {(u.note || u.requestedGallons) && <div style={{ fontSize: 12, color: "#fbbf24", marginTop: 2 }}>{[u.note, u.requestedGallons ? `asked for ${Math.round(u.requestedGallons)} gal` : null].filter(Boolean).join(" · ")}</div>}
            {g > 0 ? (
              <button type="button" onClick={() => onUndo(u.tank)} style={{ ...pill(false), marginTop: 6 }}>Undo</button>
            ) : sk ? (
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                <button type="button" onClick={() => onUnskip(u.tank)} style={pill(false)}>Not skipped</button>
                {!u.added && <button type="button" aria-pressed={sk.clear} onClick={() => onToggleClear(u.tank)} style={pill(sk.clear)}>{sk.clear ? "Removed from the list ✓" : "Remove from the list"}</button>}
              </div>
            ) : open === u.tank ? (
              <div style={{ marginTop: 8 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {comps.map((c) => <button key={c.id} type="button" onClick={() => setComp(c.id)} style={{ ...pill(comp === c.id), opacity: c.ok ? 1 : 0.55 }}>C{c.n} {c.code} · {Math.round(c.gross).toLocaleString("en-US")}</button>)}
                  {comps.length === 0 && <span style={{ fontSize: 13, color: MUTE }}>Nothing aboard.</span>}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input value={gal} onChange={(e) => setGal(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Gallons" style={{ ...FIELD_SM, flex: 1 }} />
                  <button type="button" onClick={() => { const e = onFuel(comp, u.tank, Number(gal)); if (e) setErr(e); else { setOpen(null); setErr(null); } }} style={{ ...pill(true), flexShrink: 0 }}>Fuel it</button>
                  <button type="button" onClick={() => { setOpen(null); setErr(null); }} style={{ ...pill(false), flexShrink: 0 }}>Cancel</button>
                </div>
                {err && <div style={{ fontSize: 12, color: "#f87171", marginTop: 6 }}>{err}</div>}
              </div>
            ) : (
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <button type="button" onClick={() => start(u)} style={pill(true)}>Fuel it</button>
                <button type="button" onClick={() => onSkip(u.tank)} style={pill(false)}>Skip</button>
              </div>
            )}
          </div>
        );
      })}
      {adding ? (
        <div style={{ paddingTop: 10, borderTop: `1px solid ${HAIR}` }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>{KINDS.map((k) => <button key={k.v} type="button" onClick={() => setKind(k.v)} style={pill(kind === k.v)}>{k.l}</button>)}</div>
          <div style={{ display: "flex", gap: 6 }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name or number (hull, unit #)" style={{ ...FIELD_SM, flex: 1 }} />
            <button type="button" onClick={add} style={{ ...pill(true), flexShrink: 0 }}>Add</button>
            <button type="button" onClick={() => setAdding(false)} style={{ ...pill(false), flexShrink: 0 }}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} style={{ width: "100%", padding: "10px 0", border: "none", borderTop: `1px solid ${HAIR}`, background: "transparent", color: "#fff", ...CAPS, letterSpacing: "0.1em", cursor: "pointer" }}>+ Add equipment or a boat</button>
      )}
    </div>
  );
}
