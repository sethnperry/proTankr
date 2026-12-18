"use client";
// app/planner/modals/binder/CompartmentsSection.tsx
//
// Part of the Binder (equipment file) dialog.

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

import type { CompartmentRow } from "./types";
import { CompartmentRowItem } from "./CompartmentRowItem";
import { TrailerCompartmentsModal } from "@/lib/ui/driver/EquipmentDetails";

export function CompartmentsSection({
  trailerId,
  expandedId,
  onToggleExpand,
  canEdit = true,
}: {
  canEdit?: boolean;
  trailerId: string;
  expandedId: string | null;
  onToggleExpand: (id: string) => void;
}) {
  const [compartments, setCompartments] = useState<CompartmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("trailer_compartments")
      .select("trailer_id, comp_number, max_gallons, cap_gallons")
      .eq("trailer_id", trailerId)
      .eq("active", true)
      .order("comp_number");
    setCompartments((data ?? []) as CompartmentRow[]);
    setLoading(false);
  }, [trailerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return null;

  return (
    <div style={{ marginBottom: 14 }}>
      <div
        style={{
          fontSize: 12,
          fontWeight: 800,
          color: "rgba(255,255,255,0.4)",
          textTransform: "uppercase" as const,
          letterSpacing: 0.5,
          marginBottom: 4,
        }}
      >
        Compartments
        {canEdit && (
          <button type="button" onClick={() => setEditOpen(true)}
            style={{ float: "right", background: "none", border: "none", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer", padding: 0, textTransform: "none", letterSpacing: 0 }}>
            {compartments.length ? "Edit" : "+ Add compartments"}
          </button>
        )}
      </div>
      {!compartments.length && <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", padding: "4px 0" }}>No compartments yet.</div>}
      {compartments.map((c) => (
        <CompartmentRowItem
          key={c.comp_number}
          comp={c}
          isExpanded={expandedId === `trailer-comp-${c.comp_number}`}
          onToggleExpand={() => onToggleExpand(`trailer-comp-${c.comp_number}`)}
        />
      ))}
      {editOpen && <TrailerCompartmentsModal trailerId={trailerId} onClose={() => setEditOpen(false)} onDone={() => { setEditOpen(false); void load(); }} />}
    </div>
  );
}

// ─── Per-unit permit list section ───────────────────────────────────────────
