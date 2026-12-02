"use client";
// app/planner/components/squawk/SquawkBanner.tsx
//
// The blue "Squawk · N new" bar at the very top of every dashboard. Tapping it asks the page to open its Squawk
// sheet (a window event, so each page keeps its own sheet); `onOpenSquawk` is the listener pages use.

import React, { useEffect } from "react";
import { useSquawkUnread } from "@/lib/squawk/useSquawk";
import { SQUAWK_TYPES, topUnread, totalUnread, type SquawkType } from "@/lib/squawk/squawk";
import { useDashLook } from "@/app/planner/home/dashLook";

const EVENT = "proTankr:openSquawk";

/** Call from a page that owns a Squawk sheet: runs `fn` when the banner is tapped. */
export function useOpenSquawkListener(fn: (type: SquawkType) => void) {
  useEffect(() => {
    const h = (e: Event) => fn((e as CustomEvent<SquawkType>).detail);
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  });
}

export function SquawkBanner({ userId }: { userId: string | null }) {
  const L = useDashLook();
  const rows = useSquawkUnread(userId);
  const top = topUnread(rows);
  if (!top) return null;
  return (
    <button type="button" className="dash-press" onClick={() => window.dispatchEvent(new CustomEvent(EVENT, { detail: top.type }))}
      style={{ ...L.secondary, display: "flex", alignItems: "center", gap: 10, width: "100%", marginBottom: 10, textAlign: "left", color: "#fff", cursor: "pointer", borderColor: "rgba(96,165,250,0.55)", padding: "10px 14px" }}>
      <span style={{ flex: 1, fontSize: 14, fontWeight: 800 }}>Squawk · {totalUnread(rows)} new<span style={{ color: L.muted, fontWeight: 600 }}> in {SQUAWK_TYPES.find((c) => c.type === top.type)?.label ?? "a channel"}</span></span>
      <span style={{ color: L.muted }}>›</span>
    </button>
  );
}
