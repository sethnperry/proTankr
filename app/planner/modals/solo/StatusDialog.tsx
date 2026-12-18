"use client";
// app/planner/modals/solo/StatusDialog.tsx
//
// Update Status (STUD) for equipment you hold, and everything that follows from it.
//
// STUD from the main screen on a coupled pair asks what to do, then offers only Deadline and Readyline (it is already in use, by
// you):
//  - Swap Truck: the truck is parked; a focused list of loose trucks picks the trailer's new truck (the pairing is confirmed).
//    The only other way out is Park the trailer, whose status opens with the truck's location.
//  - Spot Trailer: the trailer is parked; Bobtail runs the truck alone, Hook opens a focused list of loose trailers.
//  - Park · Decoupled: both units are parked, apart, and you hold nothing.
//  - Park · Coupled: both are parked together, still a pair, and you hold nothing.
// Closing a focused list early never leaves it half-done: a trailer with no truck asks to park it or pick a truck, a truck with
// no trailer asks to run bobtail or pick a trailer.

import { useState } from "react";
import EquipmentStatusModal from "../EquipmentStatusModal";
import { FocusedPicker } from "./FocusedPicker";
import { supabase } from "@/lib/supabase/client";
import type { SoloModel } from "./useSoloEquipment";

const optStyle: React.CSSProperties = { width: "100%", padding: "16px 18px", borderRadius: 2, marginBottom: 10, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 16, fontWeight: 800, textAlign: "left", cursor: "pointer" };
const primaryStyle: React.CSSProperties = { ...optStyle, background: "#fff", color: "#000" };

function Sheet({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 85, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#151515", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 2, padding: 20, maxWidth: 360, width: "100%" }}>
        <div style={{ fontWeight: 900, fontSize: 16, marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", lineHeight: 1.6, marginBottom: 16 }}>{body}</div>
        {children}
      </div>
    </div>
  );
}

export function StatusDialog({ m }: { m: SoloModel }) {
  const {
    companyId,
    loadEquipment,
    onClose,
    onRefreshCombos,
    onRefreshCurrentEquipment,
    onSelectComboId,
    selectedTruckId,
    selectedTrailerId,
    trucks,
    trailers,
    setAwaitingTruck,
    setAwaitingTrailer,
    setPickerOpen,
    setSelectedTrailerId,
    setSelectedTruckId,
    setStatusFlow,
    setStatusTarget,
    setCurrentEquipment,
    statusFlow,
    statusTarget,
    studTargetOpen,
    setStudTargetOpen,
    startStud,
    pairConfirm,
    setPairConfirm,
    closeAsk,
    setCloseAsk,
    awaitTrailerId,
    setAwaitTrailerId,
    finishCouple,
    openStatusFor,
    focusPick,
    setFocusPick,
    spotChoiceOpen,
    setSpotChoiceOpen,
  } = m;

  const [parkedTruckId, setParkedTruckId] = useState<string | null>(null);
  const [swapPin, setSwapPin] = useState<{ lat: number; lon: number; label: string | null; placeId: string | null } | null>(null);
  const truckName = trucks.find((t) => t.truck_id === selectedTruckId)?.truck_name ?? null;
  const trailerName = trailers.find((t) => t.trailer_id === selectedTrailerId)?.trailer_name ?? null;
  const askTrailerName = trailers.find((t) => t.trailer_id === closeAsk?.trailerId)?.trailer_name ?? null;
  const refreshAll = async () => {
    await onRefreshCurrentEquipment?.();
    await Promise.all([loadEquipment(), onRefreshCombos()]);
  };

  // Parking no longer splits a pair by itself (that is the point of the End shift fix), so every park here breaks the pairing, then
  // keeps whichever unit stays with the driver (or neither).
  async function splitPair(kind: "truck" | "trailer", id: string, keep: "truck" | "trailer" | null) {
    try {
      const { data } = await supabase.from("equipment_combos").select("combo_id, truck_id, trailer_id")
        .eq("active", true).eq(kind === "truck" ? "truck_id" : "trailer_id", id).limit(1);
      const c = ((data ?? []) as any[])[0];
      if (!c) return;
      await supabase.rpc("decouple_combo", { p_combo_id: c.combo_id });
      // Only a truck is held on its own (bobtail). A trailer is never held without a truck: it waits in the app (awaitTrailerId).
      if (setCurrentEquipment) await setCurrentEquipment(keep === "truck" ? c.truck_id : null, null);
    } catch { /* the status already saved; the pair can be split from the picker */ }
  }

  // Running a truck with no trailer: In Use, Bobtail.
  async function confirmBobtail() {
    const c = closeAsk;
    setCloseAsk(null);
    if (!c || !selectedTruckId) return;
    try {
      await supabase.rpc("set_equipment_status", { p_unit_kind: "truck", p_unit_id: selectedTruckId, p_status: "in_use", p_sub_status: "Bobtail" });
      if (setCurrentEquipment) await setCurrentEquipment(selectedTruckId, null);
    } catch { /* the truck is still held; the status can be set from STUD */ }
    setAwaitingTrailer(false);
    setFocusPick(null);
    setPickerOpen(false);
    await refreshAll();
    if (c.then === "main") onClose();
  }

  // Spot Trailer, then Bobtail: the truck runs alone, and the dashboard is next.
  async function runBobtail() {
    setSpotChoiceOpen(false);
    setFocusPick(null);
    if (!selectedTruckId) return;
    try {
      await supabase.rpc("set_equipment_status", { p_unit_kind: "truck", p_unit_id: selectedTruckId, p_status: "in_use", p_sub_status: "Bobtail" });
      if (setCurrentEquipment) await setCurrentEquipment(selectedTruckId, null);
    } catch { /* the truck is still held; the status can be set from STUD */ }
    await refreshAll();
    onClose();
  }

  function confirmPair() {
    const pc = pairConfirm;
    setPairConfirm(null);
    if (!pc) return;
    setAwaitingTruck(false);
    setAwaitingTrailer(false);
    setAwaitTrailerId(null);
    setFocusPick(null);
    setPickerOpen(false);
    finishCouple(pc.truckId, pc.trailerId, pc.second); // the usual confirms (in use, away, new tare) still apply
  }

  const pairTruck = pairConfirm ? trucks.find((t) => t.truck_id === pairConfirm.truckId)?.truck_name : null;
  const pairTrailer = pairConfirm ? trailers.find((t) => t.trailer_id === pairConfirm.trailerId)?.trailer_name : null;

  return (
    <>
      {/* What to do with the pair you hold. */}
      {studTargetOpen && (
        <Sheet title="STUD" body="Park the pair, or break it up. Each choice asks for a status first.">
          <button type="button" style={optStyle} onClick={() => startStud("truck")}>Swap Truck · {truckName}</button>
          <button type="button" style={optStyle} onClick={() => startStud("trailer")}>Spot Trailer · {trailerName}</button>
          <button type="button" style={optStyle} onClick={() => startStud("both")}>Park · Decoupled</button>
          <button type="button" style={optStyle} onClick={() => startStud("coupled")}>Park · Coupled</button>
          <button type="button" style={{ ...optStyle, textAlign: "center", fontWeight: 600 }} onClick={() => setStudTargetOpen(false)}>Cancel</button>
        </Sheet>
      )}

      {/* Swap Truck: the trailer is waiting for a new truck. */}
      {focusPick === "truck" && awaitTrailerId && (
        <FocusedPicker
          m={m}
          kind="truck"
          excludeId={parkedTruckId}
          title="Select a Truck"
          note={<>Trailer <b>{trailers.find((t) => t.trailer_id === awaitTrailerId)?.trailer_name ?? ""}</b> needs a truck. Tap the truck to hook up to it.</>}
          onPick={(id) => setPairConfirm({ truckId: id, trailerId: awaitTrailerId, second: "truck" })}
          onClose={() => { setFocusPick(null); setCloseAsk({ kind: "trailer_only", then: "main", trailerId: awaitTrailerId }); }}
          footer={
            <button type="button" style={optStyle} onClick={() => { setStatusFlow("park_trailer"); openStatusFor("trailer", awaitTrailerId); }}>
              Park the trailer · {trailers.find((t) => t.trailer_id === awaitTrailerId)?.trailer_name ?? ""}
            </button>
          }
        />
      )}

      {/* Spot Trailer: the truck is left with no trailer. */}
      {focusPick === "trailer" && selectedTruckId && (
        <FocusedPicker
          m={m}
          kind="trailer"
          title="Hook a Trailer"
          note={<>Tap the trailer to hook up to truck <b>{truckName ?? ""}</b>.</>}
          onPick={(id) => setPairConfirm({ truckId: selectedTruckId, trailerId: id, second: "trailer" })}
          onClose={() => { setFocusPick(null); setCloseAsk({ kind: "truck_only", then: "main" }); }}
          footer={<button type="button" style={optStyle} onClick={() => void runBobtail()}>Run bobtail instead</button>}
        />
      )}

      {spotChoiceOpen && (
        <Sheet title="Trailer parked" body={`Truck ${truckName ?? ""} is left with no trailer. Run it bobtail, or hook up another trailer.`}>
          <button type="button" style={primaryStyle} onClick={() => { setSpotChoiceOpen(false); setFocusPick("trailer"); }}>Hook · pick a trailer</button>
          <button type="button" style={optStyle} onClick={() => void runBobtail()}>Bobtail</button>
        </Sheet>
      )}

      {statusTarget && (
        <EquipmentStatusModal
          open={!!statusTarget}
          onClose={() => {
            setStatusTarget(null);
            setStatusFlow(null);
          }}
          companyId={companyId}
          unitKind={statusTarget.kind}
          unitId={statusTarget.id}
          unitName={statusTarget.name}
          pair={statusTarget.pair ?? null}
          presetPin={statusFlow === "park_trailer" ? swapPin : undefined}
          currentStatus={statusFlow ? "readyline" : statusTarget.status}
          locationOptional={!!statusFlow}
          allowed={statusFlow ? ["deadline", "readyline"] : undefined}
          currentNotes={statusTarget.notes}
          currentSubStatus={statusTarget.subStatus}
          homeLocalArea={statusTarget.homeLocalArea}
          onSaved={(newStatus) => {
            // Deadline / Readyline release the unit from whoever held it (set_equipment_status), so it is no longer selected: drop it
            // from the local selection AND the parent's combo pointer, then refresh current equipment from the server before the combo
            // list (a stale fallback would show the truck re-paired with an earlier trailer). In Use evicts nothing.
            if (statusFlow === "park_coupled") {
              // Both parked together: still a pair, you hold nothing.
              setSelectedTruckId(null);
              setSelectedTrailerId(null);
              onSelectComboId("");
              setStatusFlow(null);
              void refreshAll();
              return;
            }
            if (statusFlow === "park_trailer") {
              // After a truck swap was started: the trailer is parked too, nothing is held, and the dashboard is next.
              setAwaitTrailerId(null);
              setFocusPick(null);
              setSelectedTrailerId(null);
              onSelectComboId("");
              setStatusFlow(null);
              setSwapPin(null);
              void (async () => { await refreshAll(); onClose(); })();
              return;
            }
            if (statusFlow === "park_both") {
              // Both parked, uncoupled: you hold nothing.
              const t = statusTarget.pair?.truckId ?? statusTarget.id;
              setSelectedTruckId(null);
              setSelectedTrailerId(null);
              onSelectComboId("");
              setStatusFlow(null);
              void (async () => { await splitPair("truck", t, null); await refreshAll(); })();
              return;
            }
            if (statusFlow === "drop_trailer") {
              // The trailer is parked. With a truck left, pick another trailer for it (or confirm bobtail); with none, you hold nothing.
              const keepTruck = !!selectedTruckId;
              setSelectedTrailerId(null);
              onSelectComboId("");
              setStatusFlow(null);
              setAwaitingTruck(false); setAwaitingTrailer(false); setAwaitTrailerId(null); setPickerOpen(false);
              if (keepTruck) setSpotChoiceOpen(true); // Bobtail or Hook
              void (async () => { await splitPair("trailer", statusTarget.id, keepTruck ? "truck" : null); await refreshAll(); })();
              return;
            }
            if (statusFlow === "park_truck") {
              // The truck is parked. A trailer can't run without one, so pick a new truck for it (the pairing is confirmed); with no
              // trailer left, you hold nothing.
              const keepTrailer = !!selectedTrailerId;
              setSelectedTruckId(null);
              onSelectComboId("");
              setStatusFlow(null);
              setAwaitingTruck(false); setAwaitingTrailer(false); setPickerOpen(false);
              if (keepTrailer) {
                setAwaitTrailerId(selectedTrailerId);
                setParkedTruckId(statusTarget.id);
                setFocusPick("truck");
                // The trailer is spotted where the truck was parked.
                void (async () => {
                  try {
                    const { data } = await supabase.from("equipment_parks").select("lat, lon, place_label, place_id").eq("unit_kind", "truck").eq("unit_id", statusTarget.id).maybeSingle();
                    const r = data as { lat: number | null; lon: number | null; place_label: string | null; place_id: string | null } | null;
                    setSwapPin(r && r.lat != null && r.lon != null ? { lat: Number(r.lat), lon: Number(r.lon), label: r.place_label ?? null, placeId: r.place_id ?? null } : null);
                  } catch { setSwapPin(null); }
                })();
              } else { setAwaitTrailerId(null); }
              void (async () => { await splitPair("truck", statusTarget.id, keepTrailer ? "trailer" : null); await refreshAll(); })();
              return;
            }
            if (newStatus !== "in_use") {
              if (statusTarget.kind === "truck") setSelectedTruckId(null);
              else setSelectedTrailerId(null);
              if (m.selectedComboId) onSelectComboId("");
            }
            void (async () => {
              if (newStatus !== "in_use") await onRefreshCurrentEquipment?.();
              await Promise.all([loadEquipment(), onRefreshCombos()]);
            })();
          }}
        />
      )}

      {/* Confirm the new pairing before it is made. */}
      {pairConfirm && (
        <Sheet title="Confirm the pairing" body={`Pair truck ${pairTruck ?? "?"} with trailer ${pairTrailer ?? "?"}? You'll run them together.`}>
          <button type="button" style={primaryStyle} onClick={confirmPair}>Pair them</button>
          <button type="button" style={optStyle} onClick={() => setPairConfirm(null)}>Cancel</button>
        </Sheet>
      )}

      {/* Closing with a truck and no trailer: confirm the bobtail. */}
      {closeAsk?.kind === "truck_only" && (
        <Sheet title="Run bobtail?" body={`You're keeping truck ${truckName ?? ""} with no trailer. Its status becomes In Use · Bobtail.`}>
          <button type="button" style={primaryStyle} onClick={() => void confirmBobtail()}>Confirm bobtail</button>
          <button type="button" style={optStyle} onClick={() => { const c = closeAsk; setCloseAsk(null); if (c?.then === "main") { setAwaitingTruck(false); setAwaitingTrailer(false); setFocusPick("trailer"); } }}>Pick a trailer</button>
        </Sheet>
      )}

      {/* Closing with a trailer and no truck: a trailer is never in use without power. */}
      {closeAsk?.kind === "trailer_only" && (
        <Sheet title="This trailer needs a truck" body={`Trailer ${askTrailerName ?? ""} can't be in use without power. Park it with a status, or select a truck for it.`}>
          <button type="button" style={primaryStyle} onClick={() => { const id = closeAsk.trailerId; setCloseAsk(null); if (id) { setStatusFlow("drop_trailer"); openStatusFor("trailer", id); } }}>STUD the trailer</button>
          <button type="button" style={optStyle} onClick={() => { const id = closeAsk.trailerId ?? null; const back = closeAsk.then; setCloseAsk(null); setAwaitingTrailer(false); setAwaitTrailerId(id); if (back === "main") { setFocusPick("truck"); return; } setAwaitingTruck(true); setPickerOpen(true); }}>Select a truck</button>
          <button type="button" style={optStyle} onClick={() => setCloseAsk(null)}>Cancel</button>
        </Sheet>
      )}
    </>
  );
}
