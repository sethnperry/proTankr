"use client";
// app/planner/modals/LoadingModal.tsx
//
// Plan Review before loading, and the read-only Load Report after. This file only
// composes: the model is loading/useLoadingModel, the pieces are in loading/.

import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { BackArrow } from "@/lib/ui/BackArrow";
import { useLoadingModel } from "./loading/useLoadingModel";
import { PlanView } from "./loading/PlanView";
import { ReportView } from "./loading/ReportView";
import { LoadingStartView } from "./loading/LoadingStartView";
import { FinishOverlays } from "./loading/FinishOverlays";
import { TourSpotlights } from "./loading/TourSpotlights";
import type { LoadingModalProps } from "./loading/types";

export type { LoadingTripMode, TripCompExtra, TripLoadExtras, ProductInputs, TuneRow } from "./loading/types";

export default function LoadingModal(props: LoadingModalProps) {
  const m = useLoadingModel(props);
  return (
    <FullscreenModal open={m.open} title={m.report ? "Load Report" : m.startScreen ? "Loading" : "Plan Review"} onClose={m.onClose} footer={null} hideCloseButton
      headerLeft={!m.report && props.onBack ? <BackArrow onClick={props.onBack} /> : undefined}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: "100%", boxSizing: "border-box" }}>
        {m.report ? <ReportView m={m} /> : m.startScreen ? <LoadingStartView m={m} /> : <PlanView m={m} />}
      </div>
      <FinishOverlays m={m} />
      <TourSpotlights m={m} />
    </FullscreenModal>
  );
}
