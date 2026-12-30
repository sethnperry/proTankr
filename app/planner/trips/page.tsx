"use client";
// app/planner/trips/page.tsx
//
// The driver's trips, newest first (their own, whatever truck or place), each opening its Product Transfer
// Document (docs/trip-workflow-design.md §13). The list itself is the shared TripsBrowser. A lead, and the owner
// (super admin), see every driver's trips in the company here instead of only their own.

import React from "react";
import { useCalculatorShell } from "../CalculatorShellContext";
import { TripsBrowser } from "../components/trip/TripsBrowser";
import { usePending } from "@/lib/ui/pending";

export default function TripsPage() {
  const nav = usePending();
  const shell = useCalculatorShell();
  // Wait for the role to settle so the list doesn't swap from "mine" to "everyone's" a moment after it opens.
  const ready = shell.role != null && shell.isSuperAdminResolved;
  const company = shell.role === "lead" || shell.isSuperAdmin;
  return (
    <div style={{ padding: 16, paddingBottom: 40, maxWidth: 640, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>Trips & PTDs</div>
        <button type="button" onClick={() => nav.go("blank", "/planner/trips/blank")} aria-busy={nav.is("blank")}
          style={{ border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "#fff", borderRadius: 2, padding: "8px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          Blank PTD
        </button>
      </div>
      {ready && <TripsBrowser mode={company ? "company" : "driver"} userId={shell.effectiveUserId || null} companyId={shell.companyId || null} canForceCancel={!!shell.isSuperAdmin} />}
    </div>
  );
}
