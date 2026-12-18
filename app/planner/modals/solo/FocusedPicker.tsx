"use client";
// app/planner/modals/solo/FocusedPicker.tsx
//
// The pick after a park: one column of loose trucks (a new truck for a trailer that is waiting) or of loose trailers (a new
// trailer for a truck), drawn exactly like the Select Equipment board, with the same Filter. Tapping a unit hands its id to
// the caller; the footer holds the one other way out.

import React from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { EquipmentBoard } from "../../components/equipment/EquipmentBoard";
import { FilterBanner } from "./FilterBanner";
import type { SoloModel } from "./useSoloEquipment";

export function FocusedPicker({ m, kind, title, note, onPick, onClose, footer, excludeId }: {
  /** The unit just parked: it is loose now, but not what is being picked. */
  excludeId?: string | null;
  m: SoloModel; kind: "truck" | "trailer"; title: string; note: React.ReactNode;
  onPick: (id: string) => void; onClose: () => void; footer?: React.ReactNode;
}) {
  const { boardRows, claimedByCombo, boardStatus, filter, loading, setFilterOpen } = m;
  const filtered = !!(filter.region || filter.localArea || filter.awayOnly);
  return (
    <FullscreenModal
      open
      onClose={onClose}
      title={title}
      footer={null}
      headerRight={
        <button type="button" onClick={() => setFilterOpen(true)}
          style={{ background: "none", border: "none", cursor: "pointer", color: filtered ? "#fff" : "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: 800, letterSpacing: 0.3 }}>
          Filter{filtered ? " •" : ""}
        </button>
      }
    >
      <div style={{ position: "relative", height: "100%", overflowY: "auto", minHeight: 0 }}>
        <div style={{ border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.06)", padding: "10px 12px", marginBottom: 12, fontSize: 13, lineHeight: 1.5 }}>{note}</div>
        <FilterBanner m={m} />
        <EquipmentBoard
          rows={{ combos: [], trucks: kind === "truck" ? boardRows.trucks.filter((u) => u.id !== excludeId) : [], trailers: kind === "trailer" ? boardRows.trailers.filter((u) => u.id !== excludeId) : [] }}
          only={kind}
          claimedByCombo={claimedByCombo}
          initials={boardStatus.initials}
          activity={boardStatus.activity} destByTrailer={boardStatus.destByTrailer} lastPlaceByTrailer={boardStatus.lastPlaceByTrailer}
          strips={boardStatus.strips}
          codes={boardStatus.codesByTrailer} lastBy={boardStatus.parkedByUnit} unconfirmed={boardStatus.unconfirmed} linked={boardStatus.linked}
          loading={loading}
          onTruck={(u) => onPick(u.id)}
          onTrailer={(u) => onPick(u.id)}
        />
        {footer && <div style={{ marginTop: 20 }}>{footer}</div>}
      </div>
    </FullscreenModal>
  );
}
