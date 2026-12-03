"use client";
// app/planner/dispatch/MoveChangesBoard.tsx
//
// What drivers changed on their planned moves, and why: the plan as dispatch sent it, then each change with the time and
// reason the driver gave. Last three days. So in the morning nobody has to ask what happened.

import React from "react";
import { editSummary, type MoveEditEntry } from "@/lib/moves/moveEdits";
import type { EmptyMoveRow } from "@/lib/trips/types";

const MUTE = "rgba(255,255,255,0.55)";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });

export function MoveChangesBoard({ moves, driverName }: { moves: EmptyMoveRow[]; driverName: (id: string) => string }) {
  if (!moves.length) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      {moves.map((m) => {
        const log = (m.edit_log ?? []) as unknown as MoveEditEntry[];
        const cancelled = log.some((e) => e.cancelled);
        const plan = m.original_plan as { to?: string | null; trailer?: string | null; truck?: string | null } | null;
        return (
          <div key={m.move_id} style={{ border: `1px solid ${cancelled ? "rgba(248,113,113,0.5)" : "rgba(251,191,36,0.5)"}`, background: "#121213", padding: "12px 14px", marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <b style={{ fontSize: 15 }}>{driverName(m.driver_id)}</b>
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: cancelled ? "#f87171" : "#fbbf24" }}>{cancelled ? "Cancelled" : "Changed"}</span>
            </div>
            {plan && <div style={{ fontSize: 12, color: MUTE, marginTop: 3 }}>Dispatch planned: {[plan.truck ? `Truck ${plan.truck}` : null, plan.trailer ? `Trailer ${plan.trailer}` : "Bobtail", plan.to ? `to ${plan.to}` : null].filter(Boolean).join(" · ")}</div>}
            <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{editSummary(log, when).join("\n")}</div>
          </div>
        );
      })}
    </div>
  );
}
