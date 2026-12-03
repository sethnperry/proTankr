"use client";
// app/planner/components/trip/EditMoveSheet.tsx
//
// The driver editing a planned move on the road: equipment, where it starts and ends, the note. Dispatch's plan stays on the
// record; saving needs a reason (one tap), and the change is logged with who, when, what and why. Cancelling is inside
// here too, behind its own confirm, so it can't happen by accident.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { LocationPicker } from "./LocationPicker";
import { PlanEquipmentSheet } from "../PlanEquipmentSheet";
import { locationTitle, type DeliveryLocation, type LocationTank } from "@/lib/trips/deliveryLocations";
import { diffMove, changeText, editPatch, cancelMovePatch, MOVE_REASONS, type MoveEditable, type MoveNames } from "@/lib/moves/moveEdits";
import { RADIUS } from "@/lib/ui/look";
import type { EmptyMoveRow } from "@/lib/trips/types";

const MUTE = "rgba(255,255,255,0.55)", HAIR = "rgba(255,255,255,0.16)";
const cap: React.CSSProperties = { fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: MUTE, margin: "16px 0 6px" };
const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: 10, width: "100%", textAlign: "left", padding: "13px 14px", fontSize: 15, fontWeight: 700, background: "#0f0f10", color: "#fff", border: `1px solid ${HAIR}`, borderRadius: RADIUS, cursor: "pointer", marginBottom: 6 };
const chip = (on: boolean): React.CSSProperties => ({ padding: "11px 14px", fontSize: 14, fontWeight: 800, border: `1px solid ${on ? "#fff" : HAIR}`, background: on ? "#fff" : "transparent", color: on ? "#000" : "#fff", cursor: "pointer", borderRadius: RADIUS });

export function EditMoveSheet({ open, move, onClose, companyId, userId, names, locations, tanks, onLocationAdded, onSave, onCancelMove }: {
  open: boolean; move: EmptyMoveRow | null; onClose: () => void; companyId: string | null; userId: string; names: MoveNames;
  locations: DeliveryLocation[]; tanks: LocationTank[]; onLocationAdded: () => void;
  /** The fields to write (the edit, with the dispatcher's original plan and the log entry already in it). */
  onSave: (patch: Record<string, unknown>) => void;
  onCancelMove: (patch: Record<string, unknown>) => void;
}) {
  const [cache, setCache] = useState<Record<string, string>>({});
  const [v, setV] = useState<MoveEditable | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const [equipOpen, setEquipOpen] = useState(false);
  const [pick, setPick] = useState<"from" | "to" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open && move) { setV({ truck_id: move.truck_id, trailer_id: move.trailer_id, from_place_id: move.from_place_id, from_text: move.from_text, to_place_id: move.to_place_id, to_text: move.to_text, planned_note: move.planned_note ?? null }); setReason(null); setWhy(""); setErr(null); setConfirmCancel(false); } }, [open, move]);
  if (!move || !v) return <FullscreenModal open={false} title="" onClose={onClose} footer={null}>{null}</FullscreenModal>;

  // A unit picked just now may not be in the dashboard's own name lists (a parked trailer), so remember the picker's label.
  const nm: MoveNames = { ...names, truck: (id) => (id ? cache[id] ?? names.truck(id) ?? "Truck" : null), trailer: (id) => (id ? cache[id] ?? names.trailer(id) ?? "Trailer" : null) };
  const changes = diffMove(move, v, nm);
  const need = changes.length > 0 || confirmCancel;
  const reasonOk = !!reason && (reason !== "other" || why.trim().length > 0);
  const save = () => { if (!changes.length) return onClose(); if (!reasonOk) return setErr("Pick why it changed."); const p = editPatch(move, v, { by: userId, atIso: new Date().toISOString(), reason, note: why, names: nm }); if (p) onSave(p); };
  const cancel = () => { if (!reasonOk) return setErr("Pick why you're cancelling."); onCancelMove(cancelMovePatch(move, { by: userId, atIso: new Date().toISOString(), reason, note: why })); };
  const place = (id: string | null, t: string | null) => nm.place(id, t) ?? "Not set";

  return (
    <FullscreenModal open={open} title="Edit move" onClose={onClose} footer={null}>
      <div style={{ padding: "0 16px 24px" }}>
        {move.original_plan && <div style={{ fontSize: 12, color: MUTE, marginBottom: 4 }}>Dispatch's plan is kept on the record. Every change you make is logged.</div>}
        <div style={cap}>Equipment</div>
        <button type="button" style={row} onClick={() => setEquipOpen(true)}><span>{[nm.truck(v.truck_id) ? `Truck ${nm.truck(v.truck_id)}` : "No truck", nm.trailer(v.trailer_id) ? `Trailer ${nm.trailer(v.trailer_id)}` : "Bobtail"].join(" · ")}</span><span style={{ color: MUTE }}>›</span></button>
        <div style={cap}>From</div>
        <button type="button" style={row} onClick={() => setPick("from")}><span>{place(v.from_place_id, v.from_text)}</span><span style={{ color: MUTE }}>›</span></button>
        <div style={cap}>To</div>
        <button type="button" style={row} onClick={() => setPick("to")}><span>{place(v.to_place_id, v.to_text)}</span><span style={{ color: MUTE }}>›</span></button>
        <div style={cap}>Note</div>
        <input value={v.planned_note ?? ""} onChange={(e) => setV({ ...v, planned_note: e.target.value })} placeholder="Anything dispatch should know"
          style={{ width: "100%", boxSizing: "border-box", background: "#0f0f10", color: "#fff", border: `1px solid ${HAIR}`, borderRadius: RADIUS, fontSize: 16, padding: "12px 14px" }} />

        {need && (<>
          <div style={cap}>{confirmCancel ? "Why are you cancelling?" : "Why did it change?"}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{MOVE_REASONS.map((r) => <button key={r.id} type="button" style={chip(reason === r.id)} onClick={() => { setReason(r.id); setErr(null); }}>{r.label}</button>)}</div>
          {reason === "other" && <input autoFocus value={why} onChange={(e) => setWhy(e.target.value)} placeholder="What happened?" style={{ width: "100%", boxSizing: "border-box", marginTop: 8, background: "#0f0f10", color: "#fff", border: `1px solid ${HAIR}`, borderRadius: RADIUS, fontSize: 16, padding: "12px 14px" }} />}
          {!confirmCancel && changes.length > 0 && <div style={{ marginTop: 10, fontSize: 13, color: "#fbbf24", lineHeight: 1.5 }}>{changes.map((c) => <div key={c.field}>{changeText(c)}</div>)}</div>}
        </>)}
        {err && <div style={{ color: "#f87171", fontSize: 14, marginTop: 10 }}>{err}</div>}

        {!confirmCancel ? (<>
          <button type="button" onClick={save} style={{ width: "100%", marginTop: 16, padding: "15px 0", background: "#fff", color: "#000", border: "none", borderRadius: RADIUS, fontSize: 16, fontWeight: 900, cursor: "pointer" }}>{changes.length ? "Save changes" : "Done"}</button>
          <button type="button" onClick={() => { setConfirmCancel(true); setReason(null); setErr(null); }} style={{ width: "100%", marginTop: 22, padding: "12px 0", background: "transparent", color: "#f87171", border: "1px solid rgba(248,113,113,0.5)", borderRadius: RADIUS, fontSize: 14, fontWeight: 800, cursor: "pointer" }}>Cancel this move</button>
        </>) : (
          <div style={{ marginTop: 14, padding: 12, border: "1px solid rgba(248,113,113,0.55)", background: "rgba(248,113,113,0.06)", borderRadius: RADIUS }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>Cancel this move?</div>
            <div style={{ fontSize: 12, color: MUTE, margin: "4px 0 10px" }}>It stays on the record, marked cancelled with your reason. It counts for nothing in a report.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={() => { setConfirmCancel(false); setReason(null); }} style={{ flex: 1, padding: "12px 0", background: "transparent", color: "#fff", border: `1px solid ${HAIR}`, borderRadius: RADIUS, fontWeight: 800, cursor: "pointer" }}>Keep it</button>
              <button type="button" onClick={cancel} style={{ flex: 1, padding: "12px 0", background: "#f87171", color: "#000", border: "none", borderRadius: RADIUS, fontWeight: 900, cursor: "pointer" }}>Cancel move</button>
            </div>
          </div>
        )}
      </div>
      <PlanEquipmentSheet open={equipOpen} companyId={companyId} truckId={v.truck_id} trailerId={v.trailer_id} onPick={(p) => {
        const t = p.label.match(/Truck ([^·]+?)(?:\s*·|$)/)?.[1]?.trim(), r = p.label.match(/Trailer (.+)$/)?.[1]?.trim();
        setCache((c) => ({ ...c, ...(p.truckId && t ? { [p.truckId]: t } : {}), ...(p.trailerId && r ? { [p.trailerId]: r } : {}) }));
        setV({ ...v, truck_id: p.truckId, trailer_id: p.trailerId }); setEquipOpen(false);
      }} onClose={() => setEquipOpen(false)} />
      <LocationPicker open={pick != null} title={pick === "from" ? "From where" : "To where"} locations={locations} tanks={tanks} companyId={companyId} userId={userId}
        onPick={(p) => { setV(pick === "from" ? { ...v, from_place_id: p.locationId, from_text: p.oneOffName } : { ...v, to_place_id: p.locationId, to_text: p.oneOffName }); setPick(null); }}
        onClose={() => setPick(null)} onLocationAdded={onLocationAdded} />
    </FullscreenModal>
  );
}
