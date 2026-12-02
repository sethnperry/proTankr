"use client";
// app/planner/components/trip/PlannedVsActualCard.tsx
//
// Shown on a trip when a pickup had a plan and what was loaded differs from it. Screen only (not on the printed PTD).

import React from "react";
import type { PlanDiff } from "@/lib/trips/plannedVsActual";

const LABEL: Record<string, string> = { missing: "Not loaded", changed: "Different product", extra: "Loaded, not planned", same: "As planned" };
const COLOR: Record<string, string> = { missing: "#f87171", changed: "#fbbf24", extra: "#fbbf24", same: "rgba(255,255,255,0.5)" };

export function PlannedVsActualCard({ diffs }: { diffs: PlanDiff[] }) {
  const shown = diffs.filter((d) => d.differs);
  if (!shown.length) return null;
  return (
    <div style={{ margin: "12px 0", padding: 12, border: "1px solid rgba(255,255,255,0.14)", background: "#121213" }}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)" }}>Planned vs loaded</div>
      {shown.map((d) => (
        <div key={d.pickupId} style={{ marginTop: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Pickup {d.seq}</div>
          {d.lines.filter((l) => l.kind !== "same").map((l) => (
            <div key={l.comp} style={{ display: "flex", gap: 8, fontSize: 13, marginTop: 3 }}>
              <span style={{ width: 28, fontWeight: 800 }}>C{l.comp}</span>
              <span style={{ flex: 1 }}>{l.kind === "changed" ? `${l.planned} → ${l.actual}` : l.kind === "extra" ? l.actual : l.planned}</span>
              <span style={{ color: COLOR[l.kind], fontWeight: 700 }}>{LABEL[l.kind]}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
