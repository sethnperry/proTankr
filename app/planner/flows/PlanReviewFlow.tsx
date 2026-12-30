"use client";
// app/planner/flows/PlanReviewFlow.tsx
//
// Plan Review and the load report: the window opened by Begin Loading and by a
// finished load's report. A container: it reads the planner model with
// usePlanner() and hands LoadingModal what it shows. Mount it anywhere under
// PlannerProvider.

import { stampFinishLoading, readFinishLoading, clearFinishLoading } from "@/lib/trips/finishStamp";
import { undoBeginPickup } from "@/lib/trips/tripFlow";
import { laneNoteText } from "@/lib/trips/armDown";
import { newId } from "@/lib/trips/tripStore";
import { StampQuestion, stampClock } from "../components/StampQuestion";
import { useEffect, useState } from "react";
import { ArrivalLine, RackExtras } from "../components/rack/RackExtras";
import SourcingButton from "../components/rack/SourcingButton";
import { useRouter } from "next/navigation";
import RackDelaySheet from "../components/RackDelaySheet";
import { endRunningDelay, readRunningDelay, writeRunningDelay, type RunningDelay } from "@/lib/trips/delays";
import { reportRows } from "../utils/reportRows";
import LoadingModal from "../modals/LoadingModal";
import { styles } from "../ui/styles";
import { usePlanner } from "../PlannerContext";
import { useTripSettings } from "@/lib/trips/useTripData";
import { useDefEntryMode } from "../hooks/useDefEntryMode";
import { DEFAULT_SOP_TERMINAL } from "@/lib/sites/siteStats";

export default function PlanReviewFlow() {
  const {
    shell,
    effectiveUserId,
    loadWorkflow,
    setCompPlan,
    effectivePlanRows,
    capOverridesForReview,
    persistedCapForComp,
    livePreviewGrossLbs,
    livePreviewDiffLbs,
    targetWeight,
    unavailableComps,
    productNameById,
    productHexCodeById,
    productInputsForModal,
    tuneRows,
    onTuneProduct,
    tuneTempColor,
    fuelTempAmbientF,
    terminalLabel,
    selectedRackName,
    fuelTankGallons,
    saveFuelTankGallons,
    recentFuelPct,
    tripModeForLoading,
    recordTripLoaded,
    loadGeoShips,
    reportFromDashboard,
    handleTapTerminalInLoadingModal,
    handleBackToPlannerNoUpdate,
    handleCouldntLoad,
    handleSubmitOutageReport,
    tripPickup,
    tripWaitingPickup,
    compPlan,
    terminalProducts,
    tripStoreHook,
  } = usePlanner();
  const sopSettings = useTripSettings(shell.companyId ?? null);
  const defEntry = useDefEntryMode(shell.location.selectedTerminalId ? String(shell.location.selectedTerminalId) : null, effectiveUserId || null);
  const router = useRouter();

  // ── Rack Delay: a reason starts the running delay (same one the dashboard's Delay button shows) and warns
  // other drivers headed to this terminal. Plan Review stays open.
  const [rackDelayOpen, setRackDelayOpen] = useState(false);
  const rackProducts = [...new Map(
    reportRows(effectivePlanRows as any[], compPlan as any, (terminalProducts ?? []) as any[])
      .filter((r) => r?.productId && Number(r.planned_gallons ?? 0) > 0)
      .map((r) => [String(r.productId), { productId: String(r.productId), name: productNameById?.get(String(r.productId)) ?? "Product" }]),
  ).values()];
  // A delay at the rack is running (started here or on the dashboard): Rack Delay shows its clock and Finish Loading reads Begin Loading.
  const [rackDelayStartedAt, setRackDelayStartedAt] = useState<string | null>(null);
  useEffect(() => {
    const read = () => { const d = effectiveUserId ? readRunningDelay(effectiveUserId) : null; setRackDelayStartedAt(d && d.leg === "at_rack" ? d.startedAt : null); };
    read();
    window.addEventListener("protankr:delay", read);
    return () => window.removeEventListener("protankr:delay", read);
  }, [effectiveUserId, loadWorkflow.loadingOpen]);
  // Begin Loading: ends any delay and stamps now as the time loading really began.
  const beginLoadingAfterDelay = () => {
    const store = tripStoreHook.store;
    if (!effectiveUserId || !store) return;
    const at = new Date().toISOString();
    endRunningDelay(store, effectiveUserId, at);
    const pickup = tripPickup ?? tripWaitingPickup ?? null;
    if (pickup) store.put("trip_pickups", { pickup_id: pickup.pickup_id, begin_at: at });
    setRackDelayStartedAt(null);
  };
  const startRackDelay = async (code: any, productIds: string[], lane?: string): Promise<string | null> => {
    const pickup = tripPickup ?? tripWaitingPickup ?? null;
    if (effectiveUserId && pickup && !readRunningDelay(effectiveUserId)) {
      const d: RunningDelay = { tripId: pickup.trip_id, leg: "at_rack", code, note: lane ? laneNoteText(lane) : null, startedAt: new Date().toISOString(), pickupId: pickup.pickup_id, deliveryId: null };
      writeRunningDelay(effectiveUserId, d);
      try { window.dispatchEvent(new Event("protankr:delay")); } catch { /* not a browser */ }
    }
    const r = await handleSubmitOutageReport(code, productIds, undefined, null, lane);
    return r?.error ? "The delay started, but the warning to other drivers didn't go out. Try again from the Terminal sheet." : null;
  };

  // ── The back arrow ──
  // Before Begin Loading (a previewed plan): back to the arrival window, no question. After Begin Loading: keep or undo that
  // time, then the dashboard. Off a trip there is no clock, so it just closes.
  const [beginAsk, setBeginAsk] = useState(false);
  const livePickup = tripPickup ?? tripWaitingPickup ?? null;
  const onBack = () => {
    if (!livePickup) { loadWorkflow.setLoadingOpen(false); return; }
    if (!livePickup.begin_at) {
      loadWorkflow.setLoadingOpen(false);
      // The dashboard asks whether to keep or undo the arrival time (no separate arrival window any more).
      try { window.dispatchEvent(new Event("protankr:leaveArrival")); } catch { /* not a browser */ }
      return;
    }
    setBeginAsk(true);
  };
  const undoBeginLoading = () => {
    const store = tripStoreHook.store;
    if (store && effectiveUserId && livePickup) undoBeginPickup(store, { userId: effectiveUserId, pickup: livePickup, now: new Date(), newId });
    setBeginAsk(false);
    loadWorkflow.setLoadingOpen(false);
  };

  return (
    <>
    <LoadingModal
      onBack={onBack}
      getFinishStamp={() => (livePickup ? readFinishLoading(livePickup.pickup_id) : null)}
      onUndoFinishStamp={() => { if (livePickup) clearFinishLoading(livePickup.pickup_id); }}
      headerExtra={<ArrivalLine />}
      footerExtras={<RackExtras />}
      sourcingButton={<SourcingButton />}
      open={loadWorkflow.loadingOpen}
      onClose={() => {
        /* no accidental dismissal -- exits are the explicit buttons */
      }}
      userId={effectiveUserId}
      styles={styles}
      planRows={effectivePlanRows as any[]}
      capOverrides={capOverridesForReview}
      productNameById={productNameById}
      productHexCodeById={productHexCodeById}
      productInputs={productInputsForModal}
      equipmentLabel={shell.equipment.equipmentLabel}
      terminalLabel={terminalLabel}
      locationLabel={shell.location.locationLabel}
      rackName={selectedRackName}
      onTapTerminal={handleTapTerminalInLoadingModal}
      onSetCompartmentCap={(comp, capGallons) => {
        // Tap-to-adjust in Plan Review sets the compartment CAP (feeds the
        // weight-bounded solver -> can't overload), not a raw gallons
        // override. Bounded to the physical cap; recomputes the plan live.
        const physical = persistedCapForComp(comp);
        const clamped = Math.max(0, Math.min(physical || capGallons, Math.round(capGallons)));
        setCompPlan((prev: any) => ({
          ...prev,
          [comp]: { ...(prev[comp] ?? { empty: false, productId: "" }), capOverride: clamped },
        }));
      }}
      persistedCapForComp={persistedCapForComp}
      livePreviewGrossLbs={livePreviewGrossLbs}
      livePreviewDiffLbs={livePreviewDiffLbs}
      targetWeight={targetWeight}
      report={
        loadWorkflow.reportLines
          ? {
              lines: loadWorkflow.reportLines,
              actualGrossLbs: loadWorkflow.loadReport?.actual_gross_lbs ?? null,
            }
          : null
      }
      onNewLoad={loadWorkflow.closeLoadReport}
      onEditLoad={(entries, extras) =>
        loadWorkflow.onLoadedFromLoadingModal(entries, {
          loadId: loadWorkflow.reportLoadId ?? undefined,
          afterTripRecord: () => recordTripLoaded(extras, true),
        })
      }
      onDeleteLoad={loadWorkflow.deleteReportedLoad}
      deleteBusy={loadWorkflow.reportBusy}
      deleteError={loadWorkflow.reportError}
      onLoaded={(entries, extras) =>
        loadWorkflow.onLoadedFromLoadingModal(entries, extras ? { afterTripRecord: () => recordTripLoaded(extras, false) } : undefined)
      }
      trip={tripModeForLoading}
      onFinishLoadingStart={() => { if (effectiveUserId && tripStoreHook.store) { endRunningDelay(tripStoreHook.store, effectiveUserId); setRackDelayStartedAt(null); } const pk = tripPickup ?? tripWaitingPickup ?? null; if (pk && !pk.left_at) { const kept = Date.parse(readFinishLoading(pk.pickup_id) ?? ""); if (!(Date.now() - kept < 6 * 3600_000)) stampFinishLoading(pk.pickup_id); } loadGeoShips(); }}
      onUpdateCardOnly={handleCouldntLoad}
      onRackDelay={() => setRackDelayOpen(true)}
      beginNote={sopSettings.settings.sop_terminal_begin?.trim() || DEFAULT_SOP_TERMINAL}
      onEndRackDelay={() => { if (effectiveUserId && tripStoreHook.store) endRunningDelay(tripStoreHook.store, effectiveUserId); setRackDelayStartedAt(null); }}
      rackDelayStartedAt={rackDelayStartedAt}
      onBeginLoading={beginLoadingAfterDelay}
      loadingBegun={!(tripPickup ?? tripWaitingPickup) || !!(tripPickup ?? tripWaitingPickup)?.begin_at}
      // Back to Planner leaves the load, the arrival time and the card exactly as they are.
      onBackToPlanner={() => loadWorkflow.setLoadingOpen(false)}
      // Adjust plan: release this load (the arrival time stays) and open the Planner on the plan that was selected.
      onAdjustPlan={async () => { await handleBackToPlannerNoUpdate(); router.push("/planner?plan=1"); }}
      loadedDisabled={loadWorkflow.completeBusy}
      loadedLabel={loadWorkflow.completeBusy ? "Saving…" : "Finish Loading"}
      returnLabel={reportFromDashboard ? "Back to Dashboard" : undefined}
      errorMessage={loadWorkflow.completeError}
      allPlannedUnavailable={unavailableComps.length > 0}
      tuneRows={tuneRows}
      defEntry={defEntry}
      onTuneProduct={onTuneProduct}
      tuneTempColor={tuneTempColor}
      ambientTempF={fuelTempAmbientF}
      fuelTankGallons={fuelTankGallons}
      liveFuelPct={recentFuelPct}
      onSaveFuelTankGallons={saveFuelTankGallons}
    />
    <StampQuestion open={beginAsk && loadWorkflow.loadingOpen} title="Leave Plan Review?"
      keepLabel={`Keep begin loading time ${stampClock(livePickup?.begin_at)}`} undoLabel="Undo begin loading time"
      onKeep={() => { setBeginAsk(false); loadWorkflow.setLoadingOpen(false); }} onUndo={undoBeginLoading} onStay={() => setBeginAsk(false)} />
    {/* After Plan Review in the page, so it stacks above it. */}
    <RackDelaySheet open={rackDelayOpen} products={rackProducts} onClose={() => setRackDelayOpen(false)} onSubmit={startRackDelay} />
    </>
  );
}
