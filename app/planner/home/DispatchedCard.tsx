"use client";
// app/planner/home/DispatchedCard.tsx
//
// Loads dispatch has planned for this driver. The first one is the next to
// run; "Begin Dispatched Load" (the dashboard's big button) turns it into a
// normal trip. Shows what dispatch filled in so the driver types less.

import React from "react";
import type { TripDeliveryRow, TripPickupRow, TripRow } from "@/lib/trips/types";
import { useDashLook } from "./dashLook";

export type DispatchedItem = {
  trip: TripRow;
  order: string | null;
  terminal: string | null;
  place: string | null;
  supplier: string | null;
  delivery: string | null;
  plannedEquipment: string | null;
  equipmentDiffers: boolean;
  pickups?: TripPickupRow[];
  deliveries?: TripDeliveryRow[];
};

const when = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" })} ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

export function DispatchedCard({ items, onSwap, onRun, onOpen }: { items: DispatchedItem[]; onSwap?: (a: string, b: string) => void; onRun?: (tripId: string) => void; onOpen?: (tripId: string) => void }) {
  const L = useDashLook();
  if (items.length === 0) return null;
  return (
    <div style={{ marginBottom: 14 }}>
      {items.map((it, i) => (
        <div key={it.trip.trip_id} role={onOpen ? "button" : undefined} onClick={onOpen ? () => onOpen(it.trip.trip_id) : undefined} style={{ ...L.primary, cursor: onOpen ? "pointer" : undefined, padding: "12px 14px", marginBottom: 8, borderColor: i === 0 ? "#93c5fd" : undefined, opacity: i === 0 ? 1 : 0.8 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#93c5fd" }}>
              Dispatched{items.length > 1 ? ` · load ${i + 1}` : ""}
            </span>
            {onSwap && items.length > 1 && (
              <span style={{ marginLeft: "auto" }}>
                {(["Run earlier", "Run later"] as const).map((lab) => {
                  const other = lab === "Run earlier" ? items[i - 1] : items[i + 1];
                  return (
                    <button key={lab} type="button" aria-label={lab} disabled={!other}
                      onClick={(e) => { e.stopPropagation(); if (other) onSwap(it.trip.trip_id, other.trip.trip_id); }}
                      style={{ border: "none", background: "transparent", color: other ? "#fff" : "rgba(255,255,255,0.2)", cursor: other ? "pointer" : "default", fontSize: 14, padding: "0 6px" }}>
                      {lab === "Run earlier" ? "▲" : "▼"}
                    </button>
                  );
                })}
              </span>
            )}
            <span className="dash-num" style={{ marginLeft: onSwap && items.length > 1 ? 0 : "auto", fontSize: 12, color: L.muted }}>{when(it.trip.planned_start_at)}</span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, marginTop: 6 }}>
            {it.terminal ?? "Terminal"}{it.place && <span style={{ fontWeight: 600, color: L.muted }}> · {it.place}</span>}
          </div>
          <div style={{ fontSize: 14, color: "rgba(255,255,255,0.85)", marginTop: 2 }}>to {it.delivery ?? "delivery"}</div>
          <div className="dash-num" style={{ fontSize: 13, color: L.muted, marginTop: 6, display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
            <span>Order {it.order ?? "to enter"}</span>
            {it.supplier && <span>Supplier {it.supplier}</span>}
          </div>
          {onRun && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onRun(it.trip.trip_id); }}
              style={{ marginTop: 10, width: "100%", border: i === 0 ? "none" : "1px solid rgba(255,255,255,0.3)", background: i === 0 ? "#fff" : "transparent", color: i === 0 ? "#000" : "#fff", padding: "10px 12px", fontSize: 13, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer" }}>
              {i === 0 ? "Run this load" : "Run this load first"}
            </button>
          )}
          {it.plannedEquipment && (
            <div style={{ fontSize: 12, marginTop: 6, color: it.equipmentDiffers ? "#fb923c" : L.muted }}>
              {it.equipmentDiffers ? "⚠ Dispatch planned " : "Planned "}{it.plannedEquipment}{it.equipmentDiffers ? ". You're on different equipment." : ""}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
