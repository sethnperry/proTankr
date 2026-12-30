"use client";
// app/planner/components/ArmDownSheet.tsx
//
// An arm is down at the rack. Ask which lane (a number pad, nothing else), then which product or products when the load
// has more than one. A load of one product is never asked which. The answer goes to whoever opened this (Rack Delay, or
// the delay reason at Finish Loading); the report is specific to the rack and the product, so only drivers loading that
// product here see it.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import ValueEntryOverlay from "./ValueEntryOverlay";
import { laneProblem, normLane } from "@/lib/trips/armDown";

export type ArmDownProduct = { productId: string; name: string };

const HAIR = "rgba(255,255,255,0.12)";
const row: React.CSSProperties = { display: "flex", alignItems: "center", width: "100%", textAlign: "left", padding: "15px 14px", border: "none", borderTop: `1px solid ${HAIR}`, background: "#0f0f10", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" };

export function ArmDownSheet({ open, products, initialLane = "", onCancel, onDone }: {
  open: boolean;
  /** The products on this load. One (or none) = no product question. */
  products: ArmDownProduct[];
  initialLane?: string;
  onCancel: () => void;
  onDone: (r: { lane: string; productIds: string[] }) => void;
}) {
  const [step, setStep] = useState<"lane" | "products">("lane");
  const [lane, setLane] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => { if (open) { setStep("lane"); setLane(initialLane); setErr(null); setPicked(new Set()); } }, [open, initialLane]);

  const submitLane = () => {
    const p = laneProblem(lane);
    if (p) return setErr(p);
    setErr(null);
    if (products.length <= 1) return onDone({ lane: normLane(lane)!, productIds: products.map((x) => x.productId) });
    setStep("products");
  };
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <>
      <ValueEntryOverlay
        open={open && step === "lane"}
        title="Arm down: which lane?"
        fields={[{ key: "lane", label: "Lane", showLabel: true, value: lane, onChange: (v) => { setLane(v); setErr(null); } }]}
        hint="Just the lane number. Drivers loading this product at this rack will see it."
        error={err}
        submitLabel={products.length > 1 ? "Next" : "Report"}
        onCancel={onCancel}
        onSubmit={submitLane}
      />
      <FullscreenModal open={open && step === "products"} title={`Lane ${normLane(lane) ?? ""} is down`} onClose={() => setStep("lane")} footer={null}>
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", marginBottom: 10 }}>Which products does that arm load?</div>
        <div style={{ border: `1px solid ${HAIR}`, borderTop: "none" }}>
          {products.map((p) => {
            const on = picked.has(p.productId);
            return (
              <button key={p.productId} type="button" onClick={() => toggle(p.productId)} style={row}>
                <span style={{ flex: 1 }}>{p.name}</span>
                <span aria-hidden style={{ width: 18, height: 18, border: `1px solid ${on ? "#fff" : "rgba(255,255,255,0.3)"}`, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#00c2ff", fontSize: 14, fontWeight: 900 }}>{on ? "✓" : ""}</span>
              </button>
            );
          })}
        </div>
        <button type="button" disabled={picked.size === 0} onClick={() => onDone({ lane: normLane(lane)!, productIds: [...picked] })}
          style={{ width: "100%", marginTop: 12, padding: "15px 0", border: "none", background: "#fff", color: "#000", fontSize: 15, fontWeight: 800, cursor: "pointer", opacity: picked.size === 0 ? 0.5 : 1 }}>Report arm down</button>
        <button type="button" onClick={() => setStep("lane")} style={{ width: "100%", marginTop: 8, padding: "12px 0", border: "none", background: "transparent", color: "rgba(255,255,255,0.55)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Back</button>
      </FullscreenModal>
    </>
  );
}
