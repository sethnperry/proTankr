"use client";
// app/planner/modals/solo/PickerDialog.tsx
//
// Select Equipment: the truck/trailer grid.

import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { EquipmentBoard } from "../../components/equipment/EquipmentBoard";
import { saveBtnStyle, S } from "./styles";
import { createLongPress } from "./longPress";
import { ImportUnitModal } from "./ImportUnitModal";
import { useState } from "react";
import type { SoloModel } from "./useSoloEquipment";

export function PickerDialog({ m }: { m: SoloModel }) {
  const {
    awaitingTruck,
    awaitingTrailer,
    awaitTrailerId,
    setAwaitingTrailer,
    setAwaitTrailerId,
    setPairConfirm,
    setCloseAsk,
    boardRows,
    boardStatus,
    boardTapTrailer,
    boardTapTruck,
    canAddRemove,
    claimedByCombo,
    companyId,
    loadEquipment,
    myRole,
    coupleFrom,
    filter,
    loading,
    pickerOpen,
    scrollRef,
    selectedTrailerId,
    selectedTruckId,
    setAddTrailerOpen,
    setAddTruckOpen,
    setAwaitingTruck,
    setCoupleFrom,
    setDetailComboId,
    setFilter,
    setFilterOpen,
    setPickerOpen,
    setRemoveTarget,
    setSelectedTrailerId,
    trailers,
    trucks,
  } = m;
  const [importOpen, setImportOpen] = useState(false);
  const canImport = myRole === "admin";
  // Leaving with the hookup unfinished is never silent: a truck alone is confirmed as a bobtail, and a trailer alone has to be
  // parked or given a truck (a trailer is never in use without power).
  const requestClose = () => {
    if (awaitingTrailer && selectedTruckId && !selectedTrailerId) { setCloseAsk({ kind: "truck_only", then: "picker" }); return; }
    if (awaitingTruck && awaitTrailerId) { setCloseAsk({ kind: "trailer_only", then: "picker", trailerId: awaitTrailerId }); return; }
    setPickerOpen(false);
    setAwaitingTruck(false);
    setAwaitingTrailer(false);
    setAwaitTrailerId(null);
  };
  return (
    <>
      {/* ── Select Equipment -- the two-column truck/trailer grid + connector
          line + Filter, moved behind its own screen (per explicit
          direction: "the two column grid... needs to be in its own window
          behind a select equipment button"). Tapping a card here keeps its
          exact prior behavior (toggle/select/couple, away-confirm,
          commandeer-confirm, new-tare prompt); the main screen re-renders
          the status report once this closes. ── */}
      <FullscreenModal
        open={pickerOpen}
        onClose={requestClose}
        title="Select Equipment"
        footer={null}
        headerRight={
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: filter.region || filter.localArea || filter.awayOnly ? "#fff" : "rgba(255,255,255,0.4)",
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: 0.3,
            }}
          >
            Filter{filter.region || filter.localArea || filter.awayOnly ? " •" : ""}
          </button>
        }
      >
        <div ref={scrollRef} style={{ position: "relative", height: "100%", overflowY: "auto", minHeight: 0 }}>
          {(filter.region || filter.localArea || filter.awayOnly) && !loading && (() => {
            const shown = boardRows.combos.length * 2 + boardRows.trucks.length + boardRows.trailers.length;
            const hidden = Math.max(0, trucks.length + trailers.length - shown);
            return (
              <div style={{ border: "1px solid rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.05)", padding: "9px 12px", marginBottom: 12, fontSize: 13, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <span style={{ color: "rgba(255,255,255,0.75)" }}>
                  Filtered to <b>{[filter.region, filter.localArea?.trim(), filter.awayOnly ? "away" : null].filter(Boolean).join(" · ")}</b>
                  {hidden > 0 ? ` · ${hidden} unit${hidden === 1 ? "" : "s"} hidden` : ""}
                </span>
                <button type="button" onClick={() => setFilter({ region: null, localArea: null, awayOnly: false })}
                  style={{ background: "#fff", color: "#000", border: "none", padding: "7px 10px", fontWeight: 800, fontSize: 12, cursor: "pointer", flexShrink: 0 }}>
                  Show everything
                </button>
              </div>
            );
          })()}
          {coupleFrom && (
            <div
              style={{
                border: "1px solid rgba(255,255,255,0.3)",
                background: "rgba(255,255,255,0.06)",
                padding: "10px 12px",
                marginBottom: 12,
                fontSize: 13,
                lineHeight: 1.5,
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                alignItems: "center",
              }}
            >
              <span>
                Coupling{" "}
                <b>
                  {(coupleFrom.kind === "truck"
                    ? trucks.find((t) => t.truck_id === coupleFrom.id)?.truck_name
                    : trailers.find((t) => t.trailer_id === coupleFrom.id)?.trailer_name) ?? "unit"}
                </b>
                . Tap a {coupleFrom.kind === "truck" ? "trailer" : "truck"} to pair with it.
              </span>
              <button
                type="button"
                onClick={() => setCoupleFrom(null)}
                style={{ background: "none", border: "none", color: "#93c5fd", fontWeight: 800, cursor: "pointer" }}
              >
                Cancel
              </button>
            </div>
          )}
          {awaitingTruck && (
            <div
              style={{
                border: "1px solid rgba(255,255,255,0.3)",
                background: "rgba(255,255,255,0.06)",
                padding: "10px 12px",
                marginBottom: 12,
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              <b>Truck parked.</b> Tap a truck to hook up to{" "}
              {trailers.find((t) => t.trailer_id === awaitTrailerId)?.trailer_name ?? "the trailer"}, or tap Done to park the trailer or
              choose another way out.
            </div>
          )}
          {awaitingTrailer && (
            <div
              style={{
                border: "1px solid rgba(255,255,255,0.3)",
                background: "rgba(255,255,255,0.06)",
                padding: "10px 12px",
                marginBottom: 12,
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              <b>Trailer parked.</b> Tap a trailer to hook up to{" "}
              {trucks.find((t) => t.truck_id === selectedTruckId)?.truck_name ?? "the truck"}, or tap Done to run bobtail.
            </div>
          )}
          {!selectedTruckId && !selectedTrailerId && !coupleFrom && !awaitingTruck && !awaitingTrailer && !loading && (
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", lineHeight: 1.5, marginBottom: 12 }}>
              Tap your truck and trailer pair and choose Select. Otherwise tap your truck, then Couple, then tap your trailer.
            </div>
          )}
          <EquipmentBoard
            rows={boardRows}
            claimedByCombo={claimedByCombo}
            initials={boardStatus.initials}
            activity={boardStatus.activity} destByTrailer={boardStatus.destByTrailer} lastPlaceByTrailer={boardStatus.lastPlaceByTrailer}
            strips={boardStatus.strips}
            codes={boardStatus.codesByTrailer} lastBy={boardStatus.parkedByUnit} unconfirmed={boardStatus.unconfirmed} linked={boardStatus.linked}
            mine={{ truckId: selectedTruckId, trailerId: selectedTrailerId }}
            loading={loading}
            onCombo={(c) => setDetailComboId(c.comboId)}
            pendingId={coupleFrom?.id ?? null}
            onTruck={(u) => (awaitingTruck && awaitTrailerId ? setPairConfirm({ truckId: u.id, trailerId: awaitTrailerId, second: "truck" }) : boardTapTruck(u.id))}
            onTrailer={(u) => (awaitingTrailer && selectedTruckId ? setPairConfirm({ truckId: selectedTruckId, trailerId: u.id, second: "trailer" }) : boardTapTrailer(u.id))}
            canAdd={canAddRemove}
            onAddTruck={() => setAddTruckOpen(true)}
            onAddTrailer={() => setAddTrailerOpen(true)}
            // Long-press-to-remove is staff-only; a plain fleet driver taps to
            // select/couple and nothing else.
            longPress={
              canAddRemove
                ? (u) => {
                    const { didFire, ...handlers } = createLongPress(() => setRemoveTarget({ kind: u.kind, id: u.id, name: u.name }));
                    return { handlers: handlers as Record<string, unknown>, didFire };
                  }
                : undefined
            }
          />
          {canImport && (
            <button type="button" onClick={() => setImportOpen(true)}
              style={{ ...saveBtnStyle, background: "rgba(255,255,255,0.06)", color: "#fff", border: "1px solid rgba(255,255,255,0.18)", marginTop: 20 }}>
              Import
            </button>
          )}
          <button
            type="button"
            onClick={requestClose}
            style={{ ...saveBtnStyle, marginTop: canImport ? 10 : 20 }}
          >
            Done
          </button>
        </div>
      </FullscreenModal>
      {canImport && <ImportUnitModal open={importOpen} onClose={() => setImportOpen(false)} companyId={companyId} onImported={() => loadEquipment()} />}
    </>
  );
}
