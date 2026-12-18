"use client";
// app/planner/modals/solo/FilterBanner.tsx
//
// The "Filtered to ... N hidden / Show everything" strip at the top of the equipment pickers (the full board and the focused
// single-column pick-a-truck / pick-a-trailer lists share it, so the filter reads and clears the same way in both).

import type { SoloModel } from "./useSoloEquipment";

export function FilterBanner({ m }: { m: SoloModel }) {
  const { filter, setFilter, boardRows, trucks, trailers, loading } = m;
  if (!(filter.region || filter.localArea || filter.awayOnly) || loading) return null;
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
}
