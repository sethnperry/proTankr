"use client";
// app/planner/components/fuel/FuelSheetHost.tsx
//
// The fuel island plus the QuikQ extras around it: the driver's saved defaults, the launch setting, and the sheet
// that appears when the driver comes back from QuikQ. FuelSheet.tsx stays the screen itself; everything QuikQ-specific
// that doesn't need its internal state lives here, so the experiment can be removed without touching it.

import React, { useState } from "react";
import { FuelSheetMain } from "./FuelSheet";
import { QuikQReturnSheet } from "./QuikQReturnSheet";
import { finishQuick } from "@/lib/fuel/fuelFlow";
import { fmtStamp, type FuelPayment } from "@/lib/fuel/types";
import { clearLaunchMarker, isQuikQMethod } from "@/lib/fuel/quikq";
import { useQuikQSettings } from "@/lib/fuel/useQuikQSettings";
import { useQuikQReturn } from "@/lib/fuel/useQuikQReturn";
import { useFuelDefaults } from "@/lib/fuel/useFuelDefaults";
import { resolveStopPlace } from "@/lib/fuel/stopPlace";

type MainProps = React.ComponentProps<typeof FuelSheetMain>;
type Props = Omit<MainProps, "quikq" | "defaults" | "saveDefaults" | "pumpDownRequest" | "onFinishedFromBanner"> & {
  /** Opens the fuel sheet (the driver came back to the app with it closed). */
  onOpen?: () => void;
};

const NO_PAYMENT: Omit<FuelPayment, "purchase_id" | "company_id" | "driver_id"> = {
  is_personal: false, price_per_gallon: null, diesel_amount: null, def_amount: null, total_amount: null, vault_entry_id: null, receipt_path: null,
};

export default function FuelSheet(props: Props) {
  const { stop, userId, methods, onOpen, onClose, onDone, truckName } = props;
  const p = stop.active;
  const quikq = useQuikQSettings(!!p);
  const { defaults, saveDefaults } = useFuelDefaults(userId || null, !!p || props.open);

  const [retOpen, setRetOpen] = useState(false);
  const [gal, setGal] = useState("");
  const [pumpNo, setPumpNo] = useState("");
  const [defGal, setDefGal] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pumpReq, setPumpReq] = useState(0);

  // Back from QuikQ (within the window): one sheet. Only for a stop that has a QuikQ method staged on it.
  const staged = !!p && isQuikQMethod(methods.find((m) => m.id === p.method_id));
  useQuikQReturn({
    userId: userId || null, stopId: staged ? p!.id : null, windowMin: quikq.returnWindowMin,
    onReturn: () => { setErr(null); setRetOpen(true); },
  });

  const closeSheet = () => { setRetOpen(false); setErr(null); };

  const finished = async () => {
    if (!p || busy) return;
    setBusy(true); setErr(null);
    try {
      const place = p.state ? null : await resolveStopPlace(p.truck_id).catch(() => null);
      const done = finishQuick({ ...p, pump_number: pumpNo.trim() || p.pump_number }, {
        payKind: p.pay_kind ?? "rfid", methodId: p.method_id, odometer: p.odometer != null ? String(p.odometer) : "",
        gallons: gal, defGallons: p.products === "diesel_def" ? defGal : undefined, filledToFull: !!gal.trim(), city: place?.city, state: place?.state,
      }, new Date().toISOString());
      const ok = await stop.complete(done, NO_PAYMENT);
      if (!ok) { setErr(stop.error ?? "Couldn't save. Try again when you have signal."); setBusy(false); return; }
      clearLaunchMarker(userId);
      if (p.method_id) saveDefaults({ methodId: p.method_id });
      const mins = Math.max(0, Math.round((Date.parse(done.finished_at!) - Date.parse(done.started_at)) / 60000));
      onDone?.(`Fuel saved ${fmtStamp(done.finished_at)} · ${mins} min at the pump`);
      setGal("");
      setPumpNo("");
      setDefGal("");
      closeSheet();
      onClose();
    } catch (e: any) {
      setErr(e?.message ?? "Something went wrong");
    }
    setBusy(false);
  };

  const summary = p
    ? [truckName ? `Truck ${truckName}` : null, p.odometer != null ? `${Number(p.odometer).toLocaleString("en-US")} mi` : null, p.products === "diesel_def" ? "Diesel + DEF" : "Diesel"].filter(Boolean).join(" · ")
    : "";

  return (
    <>
      <FuelSheetMain
        {...props}
        quikq={quikq}
        defaults={defaults}
        saveDefaults={saveDefaults}
        pumpDownRequest={pumpReq}
        onFinishedFromBanner={() => { setErr(null); setRetOpen(true); }}
      />
      <QuikQReturnSheet
        open={retOpen && !!p}
        summary={summary}
        gallons={gal}
        onGallons={setGal}
        showDef={p?.products === "diesel_def"}
        defGallons={defGal}
        onDefGallons={setDefGal}
        pump={pumpNo}
        onPump={setPumpNo}
        busy={busy}
        error={err}
        onFinished={() => void finished()}
        onPumpDown={() => { closeSheet(); onOpen?.(); setPumpReq((n) => n + 1); }}
        onClose={closeSheet}
      />
    </>
  );
}
