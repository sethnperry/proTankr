"use client";
// app/planner/modals/loading/useFinishSequence.ts
//
// Finish Loading / Edit Load: one window per product (BOL, API, temp, gross, net), split loads, then times and signature on a trip.

import { useRef } from "react";
import { useFinishLeave } from "./useFinishLeave";
import { useProductsCatalog } from "@/lib/queries/useProductsCatalog";
import { apiGate } from "./apiGate";
import { useSequencePrefill } from "./useSequencePrefill";
import { useSequenceState } from "./useSequenceState";
import { numOrNull } from "../../components/trip/tripUi";
import { isDefProduct } from "@/lib/def/gravity";
import { calculateNetGallons, netMethodForProduct } from "@/lib/trips/netGallons";
import { defaultStepTimes } from "@/lib/trips/tripFlow";
import { normalizeRef } from "@/lib/trips/refs";
import { bolProblem } from "@/lib/trips/bols";
import { allocateBolGallons, buildBolGroups, distributeWhole, initialBolAssignment, type BolAssignment } from "@/lib/trips/bolGroups";
import { loadingOffset } from "@/lib/trips/useTripData";
import type { LoadingModalProps } from "./types";

import type { useLoadingBasics } from "./useLoadingBasics";

export function useFinishSequence(props: LoadingModalProps, b: ReturnType<typeof useLoadingBasics>) {
  const { productNameById, persistedCapForComp, report, onEditLoad, onLoaded, trip, editingReport, setEditingReport, orderedCompLines } = b;
  const st = useSequenceState(b);
  const capWarned = useRef<string | null>(null);
  const apiWarned = useRef<string | null>(null);
  const catalog = useProductsCatalog().data;
  const {
    compSeqIndex,
    setCompSeqIndex,
    bolAssign,
    setBolAssign,
    splitProductId,
    setSplitProductId,
    splitDraft,
    setSplitDraft,
    seqGallons,
    setSeqGallons,
    seqApi,
    setSeqApi,
    seqTemp,
    setSeqTemp,
    compEntries,
    setCompEntries,
    seqBol,
    setSeqBol,
    seqSupplier,
    setSeqSupplier,
    seqSupplierId,
    setSeqSupplierId,
    seqNet,
    setSeqNet,
    seqNetTouched,
    setSeqNetTouched,
    seqError,
    setSeqError,
    seqBusy,
    setSeqBusy,
    seqFocus,
    setSeqFocus,
    pickingSupplier,
    setPickingSupplier,
    tripExtras,
    setTripExtras,
    okBols,
    tripStep,
    setTripStep,
    tripTimes,
    setTripTimes,
    tripReasonId,
    setTripReasonId,
    tripNote,
    setTripNote,
    tripOdometer,
    setTripOdometer,
    tripSigned,
    setTripSigned,
    tripStepError,
    setTripStepError,
    finishTappedAt,
    seqGroups,
    lineByComp,
    seqGroup,
  } = st;
  useSequencePrefill(b, st);
  // Reset all sequence state whenever the modal closes, so a re-open never
  // resumes a half-finished sequence from a previous load.
  function startLogSequence() {
    // The Finish Loading tap ends loading and starts travel to the delivery.
    // A Finish Loading time kept when the driver backed out earlier (within 6 hours) is still the end of loading.
    if (trip) props.onFinishLoadingStart?.();
    const kept = trip ? props.getFinishStamp?.() : null;
    const keptMs = kept ? Date.parse(kept) : NaN;
    finishTappedAt.current = Number.isFinite(keptMs) && Date.now() - keptMs < 6 * 3600_000 && keptMs <= Date.now() ? new Date(keptMs) : new Date();
    if (orderedCompLines.length === 0) {
      onLoaded({});
      return;
    }
    setCompEntries({});
    setTripExtras({});
    setBolAssign({});
    setCompSeqIndex(0);
  }
  function startEditSequence() {
    if (!report) return;
    // Real bug caught before shipping: orderedCompLines still reflects the
    // PRE-update editingReport value here (setEditingReport is async, only
    // takes effect on the next render) -- checking it instead of
    // report.lines directly would wrongly fall through to "nothing to
    // edit" whenever the live plan (plannedLines) happens to be empty,
    // even though the report itself has real lines to edit.
    setEditingReport(true);
    if (report.lines.length === 0) {
      onEditLoad?.({});
      return;
    }
    setCompEntries({});
    setTripExtras({});
    // Compartments of one product already on different BOLs start split.
    const bols: Record<number, string | null> = {};
    if (trip) for (const l of report.lines) bols[l.comp] = trip.compDefaults[l.comp]?.bol ?? null;
    setBolAssign(
      initialBolAssignment(
        report.lines.map((l) => ({ comp: l.comp, productId: l.productId, gallons: l.gallons })),
        bols,
      ),
    );
    setCompSeqIndex(0);
  }
  function cancelLogSequence() {
    setCompSeqIndex(null);
    setEditingReport(false);
  }
  const leave = useFinishLeave({ onTrip: !!trip, editing: editingReport, getStamp: props.getFinishStamp, undoStamp: props.onUndoFinishStamp, leave: cancelLogSequence });
  function goToPreviousCompStep() {
    if (compSeqIndex == null || compSeqIndex <= 0) return;
    setCompSeqIndex(compSeqIndex - 1);
  }

  // ── Split Load: assign one product's compartments to BOLs ───────────────
  function openSplit() {
    if (!seqGroup) return;
    const pid = seqGroup.productId;
    const draft: BolAssignment = {};
    for (const g of seqGroups) if (g.productId === pid) for (const c of g.comps) draft[c] = g.bolIndex;
    setSplitDraft(draft);
    setSplitProductId(pid);
  }
  function finishSplit() {
    const pid = splitProductId;
    if (!pid) return;
    const productComps = orderedCompLines.filter((l) => l.productId === pid).map((l) => l.comp);
    const next = { ...bolAssign };
    for (const c of productComps) next[c] = splitDraft[c] ?? 1;
    // The grouping changed, so this product's confirmed windows start over.
    setCompEntries((prev) => {
      const o = { ...prev };
      for (const c of productComps) delete o[c];
      return o;
    });
    setTripExtras((prev) => {
      const o = { ...prev };
      for (const c of productComps) delete o[c];
      return o;
    });
    setBolAssign(next);
    setSplitProductId(null);
    const regrouped = buildBolGroups(
      orderedCompLines.map((l) => ({ comp: l.comp, productId: l.productId, gallons: l.gallons })),
      next,
    );
    const firstIdx = regrouped.findIndex((g) => g.productId === pid);
    setCompSeqIndex(firstIdx >= 0 ? firstIdx : 0);
  }

  async function commitCompStep() {
    if (compSeqIndex == null || seqBusy) return;
    const group = seqGroups[compSeqIndex];
    if (!group) {
      setCompSeqIndex(null);
      return;
    }

    const gallonsN = parseFloat(seqGallons);
    const apiN = parseFloat(seqApi);
    const tempN = parseFloat(seqTemp);
    // Keep the window open on invalid input rather than advancing (or
    // completing) with garbage data.
    if (!Number.isFinite(gallonsN) || !Number.isFinite(apiN) || !Number.isFinite(tempN) || gallonsN < 0) {
      setSeqError(props.defEntry?.mode === "sg" && isDefProduct(catalog.find((p) => p.product_id === group.productId)) ? "Enter the specific gravity, temp and gross." : "Enter API, temp and gross.");
      return;
    }

    const prod = catalog.find((p) => p.product_id === group.productId);
    const apiMsg = apiGate(apiWarned, `${compSeqIndex}|${apiN}|${tempN}`, apiN, tempN, prod, "Tap Next again");
    if (apiMsg) { setSeqError(apiMsg); return; }

    // The cap here is the compartments' safety cap (never the driver's own plan cap: a custom cap can be loaded
    // right up to the safety cap). Going over the safety cap warns once and the second Next logs it, because a real
    // BOL can run past it. Only a gross far past it (25%) is treated as a typo and blocked.
    if (!editingReport && persistedCapForComp) {
      const caps = group.comps.map((c) => persistedCapForComp(c));
      if (caps.every((c) => c != null)) {
        const hold = caps.reduce((t, c) => t + (c as number), 0);
        const which = group.comps.length > 1 ? "these compartments" : "this compartment";
        if (gallonsN > hold * 1.25 + 1) {
          setSeqError(`That's far more than ${which} hold (${Math.round(hold).toLocaleString()} gal). Check the gross.`);
          return;
        }
        if (gallonsN > hold + 1) {
          const key = `${compSeqIndex}|${gallonsN}`;
          if (capWarned.current !== key) {
            capWarned.current = key;
            setSeqError(`Over the safety cap for ${which} (${Math.round(hold).toLocaleString()} gal). Tap Next again to log it anyway.`);
            return;
          }
        }
      }
    }

    let bol = "";
    let netN: number | null = null;
    if (trip) {
      bol = seqBol.trim();
      const bolErr = bolProblem(bol);
      if (bolErr) {
        setSeqError(bolErr);
        return;
      }
      if (!seqSupplier.trim()) {
        setSeqError("Pick the supplier.");
        return;
      }
      netN = parseFloat(seqNetShown);
      if (!Number.isFinite(netN) || netN < 0) {
        setSeqError("Enter the net gallons.");
        return;
      }
      // A split exists because the BOLs differ.
      const key = normalizeRef(bol);
      const sameProductOther = seqGroups.some(
        (g, i) =>
          i !== compSeqIndex &&
          g.productId === group.productId &&
          tripExtras[g.comps[0]] &&
          normalizeRef(tripExtras[g.comps[0]].bol) === key,
      );
      if (sameProductOther) {
        setSeqError("Each split needs its own BOL number.");
        return;
      }
      if (!okBols.current.has(key)) {
        setSeqBusy(true);
        const dup = await trip.checkBols([bol]).catch(() => [] as string[]);
        setSeqBusy(false);
        if (dup.length) {
          setSeqError(`BOL ${bol} is already on another load.`);
          return;
        }
        okBols.current.add(key);
      }
    }

    // The BOL's gross (and net) lands on the compartments: the capped ones load to their cap and the compartment the plan
    // flexes takes the difference (see allocateBolGallons). The BOL is always right: nothing here refuses a total.
    const grossShares = allocateBolGallons(gallonsN, group.comps.map((c) => {
      const own = props.capOverrides?.[c], safety = persistedCapForComp?.(c);
      // Editing a logged load there is no plan to read caps against (the lines are what was logged), so no cap rule applies.
      const cap = editingReport ? null : [own, safety].filter((x): x is number => typeof x === "number" && Number.isFinite(x)).reduce<number | null>((m, x) => (m == null ? x : Math.min(m, x)), null);
      return { planned: lineByComp.get(c)?.gallons ?? 0, cap };
    }));
    const updated = { ...compEntries };
    group.comps.forEach((c, i) => {
      updated[c] = { gallons: grossShares[i], api: apiN, tempF: tempN };
    });
    setCompEntries(updated);

    let updatedExtras = tripExtras;
    if (trip && netN != null) {
      const netShares = distributeWhole(netN, grossShares);
      const calcShares = seqCalc != null ? distributeWhole(seqCalc, grossShares) : group.comps.map(() => null);
      updatedExtras = { ...tripExtras };
      group.comps.forEach((c, i) => {
        updatedExtras[c] = {
          bol,
          supplier: seqSupplier.trim(),
          supplierId: seqSupplierId,
          net: netShares[i],
          netCalculated: calcShares[i],
        };
      });
      setTripExtras(updatedExtras);
    }

    const isLast = compSeqIndex >= seqGroups.length - 1;
    if (isLast) {
      setCompSeqIndex(null);
      if (editingReport) {
        onEditLoad?.(updated, trip ? { byComp: updatedExtras } : undefined);
        setEditingReport(false);
      } else if (trip) {
        // On to the times window, then the signature. Begin is the Start/Begin
        // Loading tap; the end is the Finish Loading tap.
        setTripTimes(
          trip.existingTimes ??
            defaultStepTimes(
              finishTappedAt.current ?? new Date(), // the end of loading is the Finish Loading tap, not when this window opens
              loadingOffset(trip.settings),
              trip.arrivedAt,
              trip.beganAt,
              null, // not the truck-position departure: the truck can move within the rack before loading is done
            ),
        );
        setTripReasonId(trip.existingDelayReasonId);
        setTripNote(trip.existingDelayNote ?? "");
        setTripOdometer(trip.existingOdometer != null ? String(trip.existingOdometer) : "");
        setTripSigned(false);
        setTripStepError(null);
        setTripStep("times");
      } else {
        onLoaded(updated);
      }
    } else {
      setCompSeqIndex(compSeqIndex + 1);
    }
  }

  const seqCalc =
    trip && seqGroup
      ? calculateNetGallons(
          numOrNull(seqGallons),
          numOrNull(seqApi),
          numOrNull(seqTemp),
          netMethodForProduct(productNameById.get(seqGroup.productId) ?? null),
        )
      : null;
  const seqNetShown = seqNetTouched ? seqNet : seqCalc != null ? String(seqCalc) : seqNet;

  return {
    commitCompStep,
    compSeqIndex,
    setCompSeqIndex,
    splitProductId,
    setSplitProductId,
    splitDraft,
    setSplitDraft,
    seqGallons,
    setSeqGallons,
    seqApi,
    setSeqApi,
    seqTemp,
    setSeqTemp,
    compEntries,
    seqBol,
    setSeqBol,
    seqSupplier,
    setSeqSupplier,
    setSeqSupplierId,
    seqNet,
    setSeqNet,
    seqNetTouched,
    setSeqNetTouched,
    seqError,
    setSeqError,
    seqBusy,
    seqFocus,
    setSeqFocus,
    pickingSupplier,
    setPickingSupplier,
    tripExtras,
    tripStep,
    setTripStep,
    tripTimes,
    setTripTimes,
    tripReasonId,
    setTripReasonId,
    tripNote,
    setTripNote,
    tripOdometer,
    setTripOdometer,
    tripSigned,
    setTripSigned,
    tripStepError,
    setTripStepError,
    seqGroups,
    seqGroup,
    seqCalc,
    seqNetShown,
    startLogSequence,
    startEditSequence,
    cancelLogSequence,
    ...leave,
    goToPreviousCompStep,
    openSplit,
    finishSplit,
  };
}
