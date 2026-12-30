"use client";
// app/planner/components/trip/CompanyTripsSheet.tsx
//
// Every driver's trips in the company, newest first, each opening its PTD. The same list dispatch uses
// (TripsBrowser in company mode), here for a lead or the owner working from the Driver Dashboard.

import React from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { TripsBrowser } from "./TripsBrowser";

export function CompanyTripsSheet({ open, onClose, userId, companyId, canForceCancel = false }: { open: boolean; onClose: () => void; userId: string | null; companyId: string | null; canForceCancel?: boolean }) {
  return (
    <FullscreenModal open={open} title="Trips" onClose={onClose} footer={null}>
      {open && <TripsBrowser mode="company" userId={userId} companyId={companyId} canForceCancel={canForceCancel} />}
    </FullscreenModal>
  );
}
