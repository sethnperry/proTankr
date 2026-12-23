"use client";
// app/planner/components/rack/SourcingButton.tsx
//
// The Sourcing button on the loading screen: its label is the supplier picked for this load ("Sourcing · Atlas - MO"), and it
// opens the same supplier window as the Supplier button under Begin Loading (steps, notes, switch supplier).

import { useMemo, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { groupPicks } from "@/lib/suppliers/picks";
import { usePlanner } from "../../PlannerContext";
import ConnectedSupplierPanel from "../ConnectedSupplierPanel";
import { CARD_BG, CARD_BORDER, CARD_SHADOW } from "../../cards/cardTheme";

export default function SourcingButton() {
  const { resolvedSupplierPicks } = usePlanner();
  const [open, setOpen] = useState(false);
  const names = useMemo(() => groupPicks(resolvedSupplierPicks).map((g) => g.name), [resolvedSupplierPicks]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ width: "100%", padding: "12px 16px", borderRadius: 2, border: CARD_BORDER, background: CARD_BG, boxShadow: CARD_SHADOW, color: "rgba(255,255,255,0.9)", fontSize: 15, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minWidth: 0 }}
      >
        <span>Sourcing</span>
        <span style={{ color: names.length ? "#fff" : "rgba(255,255,255,0.5)", fontWeight: 800, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          · {names.length ? names.join(", ") : "Pick supplier"}
        </span>
      </button>
      <FullscreenModal open={open} title="Sourcing" onClose={() => setOpen(false)} footer={null}>
        <ConnectedSupplierPanel />
      </FullscreenModal>
    </>
  );
}
