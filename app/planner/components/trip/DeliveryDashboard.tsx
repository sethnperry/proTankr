"use client";
// app/planner/components/trip/DeliveryDashboard.tsx
//
// The delivery sequence (docs/trip-workflow-design.md §8, §9). The driver only
// taps Arrive (that stamps the time and nothing opens). Finish Delivery then
// walks through, in order:
//
//   1 Tanks      which store tank each compartment goes into, or Retain
//   2 Details    tank readings and water, bio blended, additives, issues,
//                ending miles. Everything optional unless the company asks.
//   3 Consignee  signature (a pop-out; full screen sideways)
//   4 Driver     the delivering driver's saved signature, pump offs included
//   5 Times      verify or edit. The finish time is stamped here, when this
//                window opens, because going through the steps can remind a
//                driver of something forgotten. Compared with the estimate:
//                arrival + prep allowance + gallons at the pump rate (+ grace).
//
// Progress (tank picks, readings) is saved to the trip as the driver goes;
// the rest is kept on the phone until Finish.

import { matchesTracker } from "@/lib/telematics/odometerSync";
import { TrackerCheck } from "@/app/planner/components/TrackerCheck";
import { EXTRA_KEY } from "./TripPackageSheet";
import { useEmailTripPackage } from "@/lib/trips/useTripPackagePrefs";
import { CustomSelect } from "@/lib/ui/CustomSelect";
import { NeedsFuelCard, type CompChoice, type UnitRow } from "./NeedsFuelCard";
import { SiteNotes } from "@/app/planner/components/site/SiteNotes";
import { logHere } from "@/lib/errors/client";
import { useSiteNote } from "@/lib/sites/useSites";
import { DROP_DELAY_BUILTINS } from "@/lib/trips/delays";
import { BolPagesSheet } from "./BolPagesSheet";
import { BioBlendSheet, type BioComp } from "./BioBlendSheet";
import { bioLabel, parseBio } from "@/lib/trips/bio";
import { tankAccepts } from "@/lib/trips/tankCompat";
import { bolFinishPolicy, pagesByBol, unscanned, type BolGroup } from "@/lib/trips/bols";
import { afterPartial, partialEntry, type PartialDrop } from "@/lib/trips/partialDrops";
import { cleanOdometer, MAX_ODOMETER } from "@/lib/moves/emptyMoves";
import React, { useEffect, useMemo, useState } from "react";
import ValueEntryOverlay from "@/app/planner/components/ValueEntryOverlay";
import { TankMap, type MapComp, type MapTank } from "./TankMap";
import { productColorFor } from "@/app/planner/utils/productColor";
import { useIsLandscape } from "@/app/planner/hooks/useOrientation";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { busyProps } from "@/lib/ui/pending";
import { readGeoDeparture } from "@/lib/telematics/geoDepartures";
import { defaultBeginAt, siteOutcome } from "@/lib/trips/timeOnSite";
import { resolveLimit } from "@/lib/trips/timeLimits";
import { GROUND_OPTIONS, groundLabel, type GroundType } from "@/lib/trips/deliveryLocations";
import { deliveryOffset } from "@/lib/trips/useTripData";
import { useStoreDeliveries, type StoreDelivery } from "@/app/planner/hooks/useDashboardCards";
import {
  ADDITIVES,
  BIO_BLENDS,
  DELIVERY_ISSUES,
  additiveLabel,
  fmtAgo,
  isDieselLike,
  issueLabel,
  soldPerHour,
  type DeliveryDetails,
} from "@/lib/trips/deliveryDetails";
import { supabase } from "@/lib/supabase/client";
import {
  suggestTank,
  plannedForStop,
  timesProblem,
  type DeliveredCompartment,
  type DeliveryTankReading,
  type StepTimes,
} from "@/lib/trips/tripFlow";
import {
  DISCREPANCY_COLOR,
  fmtSignedGallons,
  prefillAfter,
  tankDiscrepancy,
  tanksForProduct,
  sortTankNames,
  type Discrepancy,
  type ReadingUnit,
} from "@/lib/trips/tankReadings";
import type { DeliveryLocation, LocationTank } from "@/lib/trips/deliveryLocations";
import type { ReceptacleKind, TripCompartmentLoadRow, TripDeliveryRow, TripDeliveryTankRow } from "@/lib/trips/types";
import { saveTankOrder, type DelayReason, type TripSettings } from "@/lib/trips/useTripData";
import { TankPickList } from "./TankPickList";
import { LocationEditor } from "./LocationEditor";
import { useProductsCatalog } from "@/lib/queries/useProductsCatalog";
import { CaptureSheet } from "@/app/planner/components/capture/CaptureSheet";
import {
  SignatureAccept,
  SignaturePad,
  fieldInput,
  fmtTime,
  fromLocalInput,
  muted,
  numOrNull,
  primaryBtn,
  sectionCard,
  toLocalInput,
} from "./tripUi";

export type FinishDeliverySubmit = {
  times: StepTimes;
  delayReasonId: string | null;
  delayNote: string | null;
  unaccountedMin: number | null;
  delivered: DeliveredCompartment[];
  retained: DeliveredCompartment[];
  /** What the next driver must know about the product left aboard. Required with Retain. */
  retainNote: string | null;
  /** Parts of compartments dropped here (those compartments are also in `retained`). */
  partials: PartialDrop[];
  tanks: DeliveryTankReading[];
  consigneeName: string | null;
  consigneeSignature: string | null;
  signed: boolean;
  /** The driver's saved signature as signed, kept on the trip so the PTD can draw it. */
  signatureSvg?: string | null;
  endMiles: number | null;
  /** Optional copy of the Delivery Receipt to the customer. Off unless the driver turns it on. */
  drCopy?: { on: boolean; to: string };
  /** Equipment, boats and generators at this stop: the kind of any added, which were skipped (and taken off the list), which were fueled. */
  units?: { kinds: Record<string, ReceptacleKind>; skipped: { tank_number: string; kind: ReceptacleKind; label: string | null; clear: boolean }[]; fueled: string[] };
  bioBlends: { compartment_load_id: string; bio_blend: string | null; bio_gallons?: number | null }[];
  details: DeliveryDetails;
  /** Above or below ground for tanks the driver added here. */
  tankGround?: Record<string, GroundType>;
};

export type DeliveryProgress = {
  beginAt?: string;
  delayReasonId?: string | null;
  delayNote?: string | null;
  tanks?: DeliveryTankReading[];
  compTanks?: { compartment_load_id: string; tank_number: string | null }[];
  /** Above or below ground for tanks the driver added here, so the store remembers it. */
  tankGround?: Record<string, GroundType>;
};

export type PartialState = { gallons: number; estimated: boolean; meterStart: number | null; meterEnd: number | null };

export type ProductInfo = { name: string; code: string; hex: string | null };

const RETAIN = "__retain__";

type Reading = { before: string; after: string };
type Step = { productIdx: number; phase: "before" | "after" };
type WStep = "tanks" | "details" | "consignee" | "driver" | "times";
const WSTEPS: { id: WStep; label: string }[] = [
  { id: "tanks", label: "Tanks" },
  { id: "details", label: "Details" },
  { id: "consignee", label: "Consignee" },
  { id: "driver", label: "Driver" },
  { id: "times", label: "Times" },
];
type Draft = {
  choice: Record<string, string>;
  unit: ReadingUnit;
  extraTanks: { tank_number: string; product_id: string | null; ground?: GroundType }[];
  water: Record<string, string>;
  waterTanks: string[];
  consigneeName: string;
  consigneeSig: string | null;
  odometer?: string;
  bio?: Record<string, string>;
  additives?: string[];
  additiveNote?: string;
  issues?: string[];
  issueNote?: string;
  signedMine?: boolean;
  splits?: Record<string, { tank: string; gallons: number }[]>;
  partials?: Record<string, PartialState>;
  unitSkips?: Record<string, { clear: boolean }>;
  unitKinds?: Record<string, ReceptacleKind>;
};

const draftKey = (deliveryId: string) => `proTankr:delivery:${deliveryId}`;
function readDraft(deliveryId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(deliveryId));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}
function writeDraft(deliveryId: string, d: Draft) {
  try {
    localStorage.setItem(draftKey(deliveryId), JSON.stringify(d));
  } catch {
    /* private mode: the trip rows still hold the saved progress */
  }
}
export function clearDeliveryDraft(deliveryId: string) {
  try {
    localStorage.removeItem(draftKey(deliveryId));
  } catch {
    /* ignore */
  }
}

const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const pill = (on: boolean): React.CSSProperties => ({
  padding: "7px 12px", borderRadius: 2, fontSize: 13, fontWeight: 700, cursor: "pointer",
  border: on ? "1px solid #fff" : "1px solid rgba(255,255,255,0.18)",
  background: on ? "#fff" : "transparent", color: on ? "#000" : "rgba(255,255,255,0.7)",
});
const miniLabel: React.CSSProperties = { fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.35)", letterSpacing: 0.4, textTransform: "uppercase" };
const optionBtn: React.CSSProperties = {
  width: "100%", textAlign: "left", padding: "14px 14px", borderRadius: 2, fontSize: 16, fontWeight: 700,
  border: "1px solid rgba(255,255,255,0.14)", background: "rgba(255,255,255,0.04)", color: "#fff", cursor: "pointer",
};

function DiscrepancyLine({ d, big }: { d: Discrepancy; big?: boolean }) {
  return (
    <div style={{ fontSize: big ? 14 : 12, color: d.level === "ok" ? muted : DISCREPANCY_COLOR[d.level], fontWeight: d.level === "ok" ? 500 : 700 }}>
      Tanks rose {Math.round(d.rise).toLocaleString("en-US")} gal · delivered {Math.round(d.delivered).toLocaleString("en-US")} ·{" "}
      <span style={{ color: DISCREPANCY_COLOR[d.level] }}>{fmtSignedGallons(d.diff)}</span>
    </div>
  );
}

// Small centered card over everything (the drop-into picker).
function OptionCard({ title, dotColor, children, onClose }: { title: string; dotColor?: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 500, background: "rgba(0,0,0,0.6)",
      display: "flex", alignItems: "flex-start", justifyContent: "center",
      padding: 24, paddingTop: "calc(env(safe-area-inset-top, 0px) + 24px)",
    }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        width: "100%", maxWidth: 320, maxHeight: "calc(100dvh - 48px)", overflowY: "auto", boxSizing: "border-box",
        background: "#161616", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 2, padding: 20,
        display: "flex", flexDirection: "column", gap: 10,
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.45)", letterSpacing: 0.4, textTransform: "uppercase", marginBottom: 4 }}>
          {dotColor && <span style={{ width: 10, height: 10, borderRadius: "50%", background: dotColor, flexShrink: 0 }} />}
          {title}
        </div>
        {children}
        <button type="button" onClick={onClose} style={{ marginTop: 4, padding: "12px 0", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "transparent", color: "rgba(255,255,255,0.65)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// A collapsed row that opens in place. Collapsed unless needed.
function Section({ title, summary, summaryColor, open, onToggle, children, last }: {
  title: string; summary?: React.ReactNode; summaryColor?: string; open: boolean; onToggle: () => void; children: React.ReactNode; last?: boolean;
}) {
  return (
    <div style={{ borderBottom: last ? "none" : "1px solid rgba(255,255,255,0.06)" }}>
      <button type="button" onClick={onToggle} style={{ ...rowBtn, borderBottom: "none" }}>
        <span style={{ fontWeight: 700, flexShrink: 0 }}>{title}</span>
        <span style={{ flex: 1, minWidth: 0, textAlign: "right", fontSize: 13, color: summaryColor ?? muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {summary}
        </span>
        <span style={{ color: muted, flexShrink: 0, width: 12, textAlign: "center" }}>{open ? "▾" : "›"}</span>
      </button>
      {open && <div style={{ padding: "0 14px 14px" }}>{children}</div>}
    </div>
  );
}

function Chips({ options, picked, onToggle }: { options: readonly { code: string; label: string }[]; picked: string[]; onToggle: (code: string) => void }) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map((o) => (
        <button key={o.code} type="button" style={pill(picked.includes(o.code))} onClick={() => onToggle(o.code)}>{o.label}</button>
      ))}
    </div>
  );
}

const fmtDayTime = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

export function DeliveryDashboard({
  open, title, delivery, location, compartments, laterAboard, trailerId, savedTanks, locationTanks, settings, reasons,
  otherPlanned, beginMiles, liveOdometer, productInfo, signature, recordedDelayMin = 0, recordedDelayLabels = [], companyId = null, userId = null, ticketPhotos = 0, bolGroups = [], allLocations = [], onLocationChanged, onTicketPhotos, onSaveSignature, onSaveProgress, onSubmit, onPark, onClose,
}: {
  // The loading BOL / supplier / signature were left for later (Finish Later): finishing the delivery waits for them.
  // Park Preloaded, offered until the delivery begins.
  onPark?: () => void;
  open: boolean;
  title: string;
  delivery: TripDeliveryRow;
  location: DeliveryLocation | null; // notes (hose length is per tank)
  compartments: TripCompartmentLoadRow[]; // aboard and headed here (or unassigned)
  laterAboard: TripCompartmentLoadRow[]; // aboard, headed to another stop
  trailerId: string | null;
  savedTanks: TripDeliveryTankRow[];
  locationTanks: LocationTank[];
  settings: TripSettings;
  reasons: DelayReason[];
  otherPlanned: number; // planned deliveries after this one
  beginMiles: number | null;
  liveOdometer?: number | null; // from the truck's telematics, when connected
  productInfo: (id: string | null) => ProductInfo;
  signature: string | null;
  // Delay the driver already logged at this drop (the Delay button), subtracted before asking.
  recordedDelayMin?: number;
  recordedDelayLabels?: string[];
  // The meter ticket printed after the drop: photographed through the shared capture sheet.
  companyId?: string | null;
  userId?: string | null;
  ticketPhotos?: number;
  /** The BOL numbers on the whole trip (a split load can have several), each scanned on its own. */
  bolGroups?: BolGroup[];
  /** The company's saved locations, so a store that is not fully set up can be fixed from here. */
  allLocations?: DeliveryLocation[];
  onLocationChanged?: () => void;
  onTicketPhotos?: (paths: string[]) => void;
  onSaveSignature: (path: string) => Promise<void>;
  onSaveProgress: (p: DeliveryProgress) => void;
  onSubmit: (v: FinishDeliverySubmit) => void | Promise<void>;
  onClose: () => void;
}) {
  const landscape = useIsLandscape(480);
  const [trailerComps, setTrailerComps] = useState<{ comp_number: number; max_gallons: number }[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [readings, setReadings] = useState<Record<string, Reading>>({});
  const [unit, setUnit] = useState<ReadingUnit>("gallons");
  // The driver's tank order for this store (sort_order), kept locally once changed.
  const [tankOrderLocal, setTankOrder] = useState<Map<string, number> | null>(null);
  const tankOrder = useMemo(() => tankOrderLocal ?? new Map(
    locationTanks.filter((t) => t.location_id === delivery.location_id && t.sort_order != null).map((t) => [t.tank_number.trim(), Number(t.sort_order)] as [string, number]),
  ), [tankOrderLocal, locationTanks, delivery.location_id]);
  const [extraTanks, setExtraTanks] = useState<{ tank_number: string; product_id: string | null; ground?: GroundType }[]>([]);
  const [newTankGround, setNewTankGround] = useState<GroundType | "">("");
  const [newTankErr, setNewTankErr] = useState<string | null>(null);
  const [water, setWater] = useState<Record<string, string>>({});
  const [waterTanks, setWaterTanks] = useState<string[]>([]);
  const [consigneeName, setConsigneeName] = useState("");
  const [consigneeSig, setConsigneeSig] = useState<string | null>(null);
  const [odometer, setOdometer] = useState("");
  const [bio, setBio] = useState<Record<string, string>>({}); // bio gallons by compartment_load_id
  const [bioOpen, setBioOpen] = useState(false);
  const [additives, setAdditives] = useState<string[]>([]);
  const [additiveNote, setAdditiveNote] = useState("");
  const [issues, setIssues] = useState<string[]>([]);
  const [issueNote, setIssueNote] = useState("");
  const [signedMine, setSignedMine] = useState(false);
  // A compartment poured into more than one tank (only set when it has 2 or more).
  const [splits, setSplits] = useState<Record<string, { tank: string; gallons: number }[]>>({});
  const [armedId, setArmedId] = useState<string | null>(null);
  const [splitId, setSplitId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Pop-outs and sections
  const [section, setSection] = useState<string | null>(null);
  // Who gets the trip package when the order closes (the last stop only). The send step at the end uses the same choices.
  const emailPkg = useEmailTripPackage(userId ?? null);
  const [pkgExtra, setPkgExtra] = useState("");
  useEffect(() => { try { setPkgExtra(localStorage.getItem(EXTRA_KEY) ?? ""); } catch { /* storage blocked */ } }, []);
  const pkgExtraCount = pkgExtra.split(/[\s,;]+/).filter(Boolean).length;
  const [drOn, setDrOn] = useState(!!delivery.dr_copy_enabled);
  const [drTo, setDrTo] = useState(delivery.dr_copy_to ?? "");
  const siteNote = useSiteNote("location", delivery.location_id ?? null);
  const [pickFor, setPickFor] = useState<string | null>(null); // compartment_load_id
  // Part of a compartment dropped here, the rest kept aboard (wet hose or a partial drop).
  const [partials, setPartials] = useState<Record<string, PartialState>>({});
  // Equipment and boats at this stop: the ones skipped (and whether to take them off the list), and the kind of any the driver added.
  const [unitSkips, setUnitSkips] = useState<Record<string, { clear: boolean }>>({});
  const [unitKinds, setUnitKinds] = useState<Record<string, ReceptacleKind>>({});
  const [partialMode, setPartialMode] = useState(false);
  const [partialFor, setPartialFor] = useState<string | null>(null);
  const [pGal, setPGal] = useState("");
  const [pMs, setPMs] = useState("");
  const [pMe, setPMe] = useState("");
  const [pErr, setPErr] = useState<string | null>(null);
  const [allReadings, setAllReadings] = useState(false); // the After window also lists every other tank at the store
  const [showAllTanks, setShowAllTanks] = useState(false); // tanks for products not on this drop stay folded away
  const [newTankFor, setNewTankFor] = useState<string | null>(null);
  // A product dropped into a tank saved for another one it is always allowed in (E15 into regular): confirmed first.
  const [crossAsk, setCrossAsk] = useState<{ id: string; tank: string; split: boolean } | null>(null);
  const [newTankText, setNewTankText] = useState("");
  // Tanks added on the spot carry their above/below-ground choice so the store remembers it.
  const groundMap = (): Record<string, GroundType> => Object.fromEntries(extraTanks.flatMap((x) => (x.ground ? [[x.tank_number, x.ground] as const] : [])));
  const saveProgress = (p: DeliveryProgress) => onSaveProgress(extraTanks.some((x) => x.ground) ? { ...p, tankGround: groundMap() } : p);
  const [wstep, setWstep] = useState<WStep>("tanks");
  // Times window: stamped when it opens, editable.
  const [arrivedText, setArrivedText] = useState("");
  const [beginText, setBeginText] = useState("");
  const [finishText, setFinishText] = useState("");
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [retainNote, setRetainNote] = useState("");
  const [note, setNote] = useState("");
  const [lateAnswer, setLateAnswer] = useState<"yes" | "no" | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [stepErr, setStepErr] = useState<string | null>(null);
  const [waterOpen, setWaterOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  // The BOL scan for this trip (scanned once in the close-out, or earlier from another stop).
  const [bolFor, setBolFor] = useState<string | null>(null); // the BOL number being scanned
  const [bolPages, setBolPages] = useState<Record<string, number>>({});
  // The certificate of analysis for the trip (optional, one set of pages for the whole trip).
  const [coaOpen, setCoaOpen] = useState(false);
  const [coaCount, setCoaCount] = useState(0);
  const loadCoaPages = React.useCallback(async () => {
    const { data } = await supabase.from("form_captures").select("file_paths").eq("purpose", "coa").eq("ref_id", delivery.trip_id).eq("ref_type", "coa");
    setCoaCount(((data ?? []) as { file_paths: string[] | null }[]).reduce((n, r) => n + (r.file_paths?.length ?? 0), 0));
  }, [delivery.trip_id]);
  useEffect(() => { if (open) void loadCoaPages(); }, [open, loadCoaPages]);
  const loadBolPages = React.useCallback(async () => {
    const { data } = await supabase.from("form_captures").select("ref_type, file_paths").eq("purpose", "bol").eq("ref_id", delivery.trip_id).like("ref_type", "bol:%");
    setBolPages(pagesByBol((data ?? []) as { ref_type: string | null; file_paths: string[] | null }[]));
  }, [delivery.trip_id]);
  useEffect(() => { if (open) void loadBolPages(); }, [open, loadBolPages]);
  const bolWarned = React.useRef(false);
  const bolNumbers = bolGroups.filter((g) => g.bol);
  const bolMissing = unscanned(bolGroups, bolPages);
  const [err, setErr] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [consigneeOpen, setConsigneeOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cSig, setCSig] = useState<string | null>(null);
  const [cErr, setCErr] = useState<string | null>(null);
  const onCSig = React.useCallback((p: string | null) => setCSig(p), []);

  // The clock.
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [open]);

  // The truck's own odometer fills ending miles when empty. Never overwrites a typed value.
  useEffect(() => {
    // After the saved progress is loaded, which would otherwise wipe the fill when the reading is already here.
    if (open && hydrated && liveOdometer != null) setOdometer((o) => (o.trim() ? o : String(liveOdometer)));
  }, [open, hydrated, liveOdometer, delivery.delivery_id]);

  // Every carrier's recent drops at this store.
  const store = useStoreDeliveries(open ? delivery.location_id : null, open, 10);
  // The first delivery to a store must have tank readings: that is how its tank layout gets established.
  const firstDrop = !!delivery.location_id && store.loaded && store.items.length === 0;

  // Trailer compartment sizes, for the bar widths.
  useEffect(() => {
    if (!open || !trailerId) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.from("trailer_compartments").select("comp_number, max_gallons").eq("trailer_id", trailerId);
      if (!cancelled && data) {
        setTrailerComps((data as any[]).map((r) => ({ comp_number: Number(r.comp_number), max_gallons: Number(r.max_gallons ?? 0) })));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, trailerId]);

  // Load saved progress when the screen opens.
  useEffect(() => {
    if (!open) {
      setHydrated(false);
      return;
    }
    const d = readDraft(delivery.delivery_id);
    const r: Record<string, Reading> = {};
    const w: Record<string, string> = {};
    for (const t of savedTanks) {
      r[t.tank_number] = { before: str(t.before_reading), after: str(t.after_reading) };
      if (t.water_reading != null) w[t.tank_number] = str(t.water_reading);
    }
    setReadings(r);
    setWater(d?.water ?? w);
    setWaterTanks(d?.waterTanks ?? Object.keys(w));
    const savedUnit = savedTanks.find((t) => t.reading_unit && t.reading_unit !== "none")?.reading_unit as ReadingUnit | undefined;
    setUnit(savedUnit ?? d?.unit ?? "gallons");
    const extra = d?.extraTanks ?? [];
    for (const t of savedTanks) {
      if (!extra.some((x) => x.tank_number === t.tank_number)) extra.push({ tank_number: t.tank_number, product_id: t.product_id });
    }
    setExtraTanks(extra);
    setConsigneeName(d?.consigneeName || delivery.consignee_name || "");
    setConsigneeSig(d?.consigneeSig || delivery.consignee_signature || null);
    setOdometer(d?.odometer ?? "");
    const b: Record<string, string> = { ...(d?.bio ?? {}) };
    for (const c of compartments) if (b[c.compartment_load_id] == null && c.bio_gallons != null) b[c.compartment_load_id] = String(c.bio_gallons);
    setBio(b);
    setPartials(d?.partials ?? {});
    setAdditives(d?.additives ?? []);
    setAdditiveNote(d?.additiveNote ?? "");
    setIssues(d?.issues ?? []);
    setIssueNote(d?.issueNote ?? "");
    setSignedMine(!!d?.signedMine);
    setSplits(d?.splits ?? {});
    setUnitSkips(d?.unitSkips ?? {});
    setUnitKinds(d?.unitKinds ?? {});
    setArmedId(null);
    setSplitId(null);
    const ch: Record<string, string> = {};
    for (const c of compartments) {
      ch[c.compartment_load_id] = d?.choice?.[c.compartment_load_id]
        ?? c.tank_number ?? (plannedForStop(delivery, c.comp_number) === false ? null : suggestTank(c.product_id, locationTanks)) ?? "";
    }
    setChoice(ch);
    setSection(null);
    setPickFor(null);
    setStep(null);
    setWstep("tanks");
    setLateAnswer(null);
    setConsigneeOpen(false);
    setErr(null);
    setFinishing(false);
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, delivery.delivery_id]);

  // New compartments (a reroute brought one here) get a default pick.
  useEffect(() => {
    if (!open || !hydrated) return;
    setChoice((m) => {
      let changed = false;
      const next = { ...m };
      for (const c of compartments) {
        if (next[c.compartment_load_id] == null) {
          next[c.compartment_load_id] = c.tank_number ?? (plannedForStop(delivery, c.comp_number) === false ? null : suggestTank(c.product_id, locationTanks)) ?? "";
          changed = true;
        }
      }
      return changed ? next : m;
    });
  }, [open, hydrated, compartments, locationTanks]);

  // Keep the phone-only parts of the draft.
  useEffect(() => {
    if (!open || !hydrated) return;
    writeDraft(delivery.delivery_id, {
      choice, unit, extraTanks, water, waterTanks, consigneeName, consigneeSig,
      odometer, bio, additives, additiveNote, issues, issueNote, signedMine, splits, partials, unitSkips, unitKinds,
    });
  }, [open, hydrated, delivery.delivery_id, choice, unit, extraTanks, water, waterTanks, consigneeName, consigneeSig,
    odometer, bio, additives, additiveNote, issues, issueNote, signedMine, splits, partials, unitSkips, unitKinds]);

  const rows = useMemo(() => [...compartments].sort((a, b) => a.comp_number - b.comp_number), [compartments]);
  const gross = (c: TripCompartmentLoadRow) => Number(c.gross_gallons ?? c.net_gallons ?? 0);
  const delivered = rows.filter((c) => choice[c.compartment_load_id] && choice[c.compartment_load_id] !== RETAIN);
  const retained = rows.filter((c) => choice[c.compartment_load_id] === RETAIN);
  // A partial counts only while its compartment still goes into a tank and the amount is less than what is aboard.
  const partialOf = (c: TripCompartmentLoadRow): PartialState | null => {
    const p = partials[c.compartment_load_id]; const t = choice[c.compartment_load_id];
    return p && t && t !== RETAIN && p.gallons < gross(c) ? p : null;
  };
  const partialRows = delivered.filter((c) => partialOf(c));
  const retainedAll = [...retained, ...partialRows];
  const unpicked = rows.filter((c) => !choice[c.compartment_load_id]);
  const pumpOff = delivery.delivery_type === "pump_off";
  const nextLeg = retainedAll.length > 0 || otherPlanned > 0;
  const isLast = !nextLeg;
  const unitSuffix = unit === "gallons" ? "gal" : "in";
  const arrivedAt = delivery.arrived_at ?? delivery.begin_at ?? new Date().toISOString();
  const miles = numOrNull(cleanOdometer(odometer));

  // Where a compartment goes: its split, or its one tank with all the gallons.
  const targetsFor = (c: TripCompartmentLoadRow): { tank: string; gallons: number }[] => {
    const sp = splits[c.compartment_load_id];
    if (sp && sp.length > 1) return sp;
    const t = choice[c.compartment_load_id];
    return t && t !== RETAIN ? [{ tank: t, gallons: partialOf(c)?.gallons ?? gross(c) }] : [];
  };
  // Products dropped here, each with every store tank that holds it plus any
  // tank a compartment was sent into.
  const products = useMemo(() => {
    const ids: (string | null)[] = [];
    for (const c of delivered) if (!ids.includes(c.product_id)) ids.push(c.product_id);
    return ids.map((pid) => {
      const comps = delivered.filter((c) => c.product_id === pid);
      const tanks = tanksForProduct(pid, locationTanks, extraTanks, tankOrder);
      for (const c of comps) {
        for (const x of targetsFor(c)) if (!tanks.includes(x.tank)) tanks.push(x.tank);
      }
      return { productId: pid, comps, tanks, gallons: comps.reduce((t, c) => t + gross(c), 0) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delivered.map((c) => `${c.compartment_load_id}:${choice[c.compartment_load_id]}`).join("|"), JSON.stringify(splits), locationTanks, extraTanks]);
  const allTanks = useMemo(() => [...new Set(products.flatMap((p) => p.tanks))], [products]);

  // Bio is blended on site from the store's bio tank into the same tank as its diesel, so it adds to the tank's rise (not to the load).
  const bioOf = (c: TripCompartmentLoadRow) => parseBio(bio[c.compartment_load_id]) ?? 0;
  const intoTank = (n: string) => delivered.reduce((t, c) => {
    const ts = targetsFor(c), all = ts.reduce((a, b) => a + b.gallons, 0), b = bioOf(c);
    return t + ts.filter((x) => x.tank === n).reduce((a, x) => a + x.gallons + (all > 0 ? b * (x.gallons / all) : 0), 0);
  }, 0);
  const pairsFor = (tanks: string[]) => tanks.map((n) => ({ before: numOrNull(readings[n]?.before ?? ""), after: numOrNull(readings[n]?.after ?? "") }));
  // Products that share a tank (E15 and regular into one tank) are compared together: the tank's rise is all of what went in.
  const discrepancyFor = (p: (typeof products)[number]) => {
    const group = products.filter((q) => q === p || q.tanks.some((n) => p.tanks.includes(n)));
    const tanks = [...new Set(group.flatMap((q) => q.tanks))];
    const delivered = group.reduce((t, q) => t + q.gallons + q.comps.reduce((a, c) => a + bioOf(c), 0), 0);
    return tankDiscrepancy(delivered, pairsFor(tanks), unit);
  };
  const readingsDone = (p: (typeof products)[number]) =>
    p.tanks.length > 0 && pairsFor(p.tanks).every((x) => x.before != null && x.after != null);

  const setReading = (num: string, patch: Partial<Reading>) =>
    setReadings((m) => ({ ...m, [num]: { ...{ before: "", after: "" }, ...m[num], ...patch } }));

  const buildTanks = (): DeliveryTankReading[] => {
    const saved = new Set(savedTanks.map((t) => t.tank_number));
    const out: DeliveryTankReading[] = [];
    for (const p of products) {
      for (const n of p.tanks) {
        const before = numOrNull(readings[n]?.before ?? "");
        const after = numOrNull(readings[n]?.after ?? "");
        const w = waterTanks.includes(n) ? numOrNull(water[n] ?? "") : null;
        if (before == null && after == null && w == null && !saved.has(n)) continue;
        if (out.some((t) => t.tank_number === n)) continue;
        out.push({ tank_number: n, product_id: tankProduct(n) ?? p.productId, before_reading: before, after_reading: after, water_reading: w, reading_unit: unit });
      }
    }
    // Tanks outside this drop's products, entered through "Enter all tanks".
    for (const [n, r] of Object.entries(readings)) {
      if (out.some((t) => t.tank_number === n)) continue;
      const before = numOrNull(r.before), after = numOrNull(r.after);
      if (before == null && after == null) continue;
      out.push({ tank_number: n, product_id: locationTanks.find((t) => t.tank_number.trim() === n)?.product_id ?? null, before_reading: before, after_reading: after, water_reading: null, reading_unit: unit });
    }
    return out;
  };
  const compTanks = () => rows.map((c) => {
    const v = choice[c.compartment_load_id];
    return { compartment_load_id: c.compartment_load_id, tank_number: v && v !== RETAIN ? v : null };
  });

  // ── What to know before getting out ───────────────────────────────────────
  // Store drops other than this one, newest first.
  const pastDrops = useMemo(
    () => store.items.filter((x) => x.deliveryId !== delivery.delivery_id && x.leftAt)
      .sort((a, b) => (b.leftAt ?? "").localeCompare(a.leftAt ?? "")),
    [store.items, delivery.delivery_id],
  );
  const lastDropAt = pastDrops[0]?.leftAt ?? null;
  const productIdsHere = useMemo(() => {
    const ids: (string | null)[] = [];
    for (const c of rows) if (!ids.includes(c.product_id)) ids.push(c.product_id);
    return ids;
  }, [rows]);
  // The store's edit page is always one tap away.
  const [editStoreOpen, setEditStoreOpen] = useState(false);
  const { data: productCatalog } = useProductsCatalog();
  const lastFor = (pid: string | null): StoreDelivery | null =>
    pid ? pastDrops.find((x) => x.products.some((p) => p.productId === pid)) ?? null : null;
  // The last drop's after reading for a tank, for gallons sold since.
  const lastTankAfter = (tank: string) => {
    for (const x of pastDrops) {
      const t = x.tanks.find((y) => y.tankNumber === tank);
      if (t) return t.unit === "gallons" ? { after: t.after, at: x.leftAt } : null;
    }
    return null;
  };

  const acceptsProduct = (compPid: string | null, tankPid: string | null) =>
    !!compPid && !!tankPid && (compPid === tankPid || tankAccepts(productInfo(compPid), productInfo(tankPid)));
  // ── Drop-into picker ───────────────────────────────────────────────────────
  const reorderTanks = (visible: string[]) => {
    const all = sortTankNames(Array.from(new Set([...locationTanks.filter((t) => t.location_id === delivery.location_id).map((t) => t.tank_number.trim()), ...extraTanks.map((t) => t.tank_number.trim()), ...visible])), tankOrder);
    const slots = all.map((n, i) => (visible.includes(n) ? i : -1)).filter((i) => i >= 0);
    const merged = [...all];
    slots.forEach((slot, k) => { merged[slot] = visible[k]; });
    setTankOrder(new Map(merged.map((n, i) => [n, i])));
    if (delivery.location_id) void saveTankOrder(delivery.location_id, merged, locationTanks);
  };
  const pickRow = pickFor ? rows.find((c) => c.compartment_load_id === pickFor) ?? null : null;
  const pickInfo = pickRow ? productInfo(pickRow.product_id) : null;
  const pickTanks = pickRow
    ? (() => {
        const ts = tanksForProduct(pickRow.product_id, locationTanks, extraTanks, tankOrder);
        // Tanks saved for a product this one is always allowed in (E15 into regular) are offered too.
        for (const t of locationTanks) {
          const n = t.tank_number.trim();
          if (t.location_id === delivery.location_id && t.is_active !== false && n && !ts.includes(n) && t.product_id && acceptsProduct(pickRow.product_id, t.product_id)) ts.push(n);
        }
        const cur = choice[pickRow.compartment_load_id];
        if (cur && cur !== RETAIN && !ts.includes(cur)) ts.push(cur);
        return ts;
      })()
    : [];
  const choose = (id: string, v: string) => {
    setSplits((m) => { if (!m[id]) return m; const { [id]: _drop, ...rest } = m; return rest; });
    setSplitId(null);
    setChoice((m) => ({ ...m, [id]: v }));
    setPartials((m) => { if (!m[id]) return m; const { [id]: _p, ...rest } = m; return rest; });
    setPickFor(null);
    setErr(null);
    saveProgress({ compTanks: [{ compartment_load_id: id, tank_number: v === RETAIN ? null : v }] });
  };
  // Tank map: connect a compartment to a tank (replace, or add when splitting).
  const tankProduct = (tank: string): string | null =>
    locationTanks.find((t) => t.tank_number === tank)?.product_id ?? extraTanks.find((t) => t.tank_number === tank)?.product_id ?? null;
  const linkComp = (id: string, tank: string, confirmed = false) => {
    const row = rows.find((c) => c.compartment_load_id === id);
    if (!row) return;
    const tp = tankProduct(tank);
    if (tp && row.product_id && tp !== row.product_id) {
      if (!acceptsProduct(row.product_id, tp)) {
        setErr(`Tank ${tank} is saved as ${productInfo(tp).name}. This compartment is ${productInfo(row.product_id).name}.`);
        return;
      }
      if (!confirmed) { setCrossAsk({ id, tank, split: splitId === id }); return; }
    }
    setErr(null);
    setArmedId(null);
    if (splitId === id) {
      const cur = targetsFor(row);
      if (cur.some((x) => x.tank === tank)) return setSplitId(null);
      const total = gross(row);
      const n = cur.length + 1;
      const share = Math.round(total / n);
      const next = [...cur.map((x) => ({ tank: x.tank, gallons: share })), { tank, gallons: Math.round(total - share * (n - 1)) }];
      setSplits((m) => ({ ...m, [id]: next }));
      setSplitId(null);
      saveProgress({ compTanks: [{ compartment_load_id: id, tank_number: next[0].tank }] });
      return;
    }
    choose(id, tank);
  };
  const setSplitGallons = (id: string, tank: string, gallons: number) =>
    setSplits((m) => ({ ...m, [id]: (m[id] ?? []).map((x) => (x.tank === tank ? { ...x, gallons } : x)) }));
  const unlinkComp = (id: string, tank: string) => {
    const row = rows.find((c) => c.compartment_load_id === id);
    if (!row) return;
    const left = targetsFor(row).filter((x) => x.tank !== tank);
    setSplitId(null);
    if (left.length > 1) return setSplits((m) => ({ ...m, [id]: left }));
    setSplits((m) => { const { [id]: _drop, ...rest } = m; return rest; });
    setChoice((m) => ({ ...m, [id]: left[0]?.tank ?? "" }));
    saveProgress({ compTanks: [{ compartment_load_id: id, tank_number: left[0]?.tank ?? null }] });
  };
  // ── Equipment and boats ("Also at this stop") ──────────────────────────────
  const unitRows: UnitRow[] = (() => {
    const out: UnitRow[] = [];
    const seen = new Set<string>();
    for (const t of locationTanks) {
      const n = t.tank_number.trim();
      if (t.location_id !== delivery.location_id || t.is_active === false || !t.needs_fuel || !n || seen.has(n)) continue;
      seen.add(n);
      out.push({ tank: n, label: t.label ?? null, kind: (t.kind as ReceptacleKind | null) ?? "tank", productId: t.product_id, note: t.request_note ?? null, requestedGallons: t.requested_qty_gallons ?? null, added: false });
    }
    for (const [n, k] of Object.entries(unitKinds)) if (!seen.has(n)) { seen.add(n); out.push({ tank: n, label: null, kind: k, productId: extraTanks.find((x) => x.tank_number === n)?.product_id ?? null, note: null, requestedGallons: null, added: true }); }
    return out;
  })();
  const unitGallons = (tank: string) => rows.reduce((t, c) => t + targetsFor(c).filter((x) => x.tank === tank).reduce((a, x) => a + x.gallons, 0), 0);
  const fuelUnit = (compId: string, tank: string, g: number): string | null => {
    const row = rows.find((c) => c.compartment_load_id === compId);
    if (!row) return "Pick the compartment it comes from.";
    if (!(g > 0)) return "Enter the gallons.";
    const total = gross(row);
    if (g > total + 0.5) return `C${row.comp_number} only has ${Math.round(total).toLocaleString("en-US")} gal aboard.`;
    const cur = targetsFor(row);
    if (cur.some((x) => x.tank === tank)) return "That compartment already goes into this unit.";
    const unitPid = unitRows.find((u) => u.tank === tank)?.productId ?? null;
    if (unitPid && row.product_id && unitPid !== row.product_id && !acceptsProduct(row.product_id, unitPid)) return `${tank} takes ${productInfo(unitPid).name}. C${row.comp_number} is ${productInfo(row.product_id).name}.`;
    setErr(null);
    if (cur.length === 0) {
      // Nothing else takes this compartment yet: the unit gets its gallons and the rest stays aboard for the next stop.
      setChoice((m) => ({ ...m, [compId]: tank }));
      if (g < total - 0.5) setPartials((m) => ({ ...m, [compId]: { gallons: Math.round(g * 10) / 10, estimated: true, meterStart: null, meterEnd: null } }));
      saveProgress({ compTanks: [{ compartment_load_id: compId, tank_number: tank }] });
      return null;
    }
    // Another tank already takes it: the unit's gallons come out of that share (largest first).
    const next = cur.map((x) => ({ ...x }));
    let take = g;
    for (const t of [...next].sort((a, b) => b.gallons - a.gallons)) { const d = Math.min(t.gallons, take); t.gallons -= d; take -= d; }
    setSplits((m) => ({ ...m, [compId]: [...next.filter((x) => x.gallons > 0.5), { tank, gallons: Math.round(g) }] }));
    saveProgress({ compTanks: [{ compartment_load_id: compId, tank_number: next[0].tank }] });
    return null;
  };
  const undoUnit = (tank: string) => { for (const c of rows) if (targetsFor(c).some((x) => x.tank === tank)) unlinkComp(c.compartment_load_id, tank); };
  const addUnit = (name: string, kind: ReceptacleKind) => {
    setUnitKinds((m) => ({ ...m, [name]: kind }));
    setExtraTanks((xs) => (xs.some((x) => x.tank_number === name) ? xs : [...xs, { tank_number: name, product_id: null }]));
  };
  const unitCompChoices: CompChoice[] = rows.map((c) => ({ id: c.compartment_load_id, n: c.comp_number, code: productInfo(c.product_id).code, gross: gross(c), ok: true }));

  const addNewTank = () => {
    const n = newTankText.trim();
    const row = newTankFor ? rows.find((c) => c.compartment_load_id === newTankFor) : null;
    if (!n || !row) return;
    if (!newTankGround) { setNewTankErr("Pick above ground (AGT) or below ground (BGT)."); return; }
    setExtraTanks((xs) => (xs.some((x) => x.tank_number === n && x.product_id === row.product_id) ? xs : [...xs, { tank_number: n, product_id: row.product_id, ground: newTankGround }]));
    choose(row.compartment_load_id, n);
    setNewTankFor(null);
    setNewTankText("");
    setNewTankGround("");
    setNewTankErr(null);
  };

  // ── Times ──────────────────────────────────────────────────────────────────
  // The driver can correct the arrival time in the Times step (Arrive tapped late), so every figure in that
  // step is measured from the corrected time, not the stamped one.
  const arrivedIso = fromLocalInput(arrivedText) || arrivedAt;
  const beginIso = fromLocalInput(beginText) || "";
  const finishIso = fromLocalInput(finishText) || "";
  const timesNow: StepTimes = { arrivedAt: arrivedIso, beginAt: beginIso || arrivedIso, leftAt: finishIso || arrivedIso };
  // One rule: total time on site, Arrive to Finish, against the company's Delivery time. A delay already logged here
  // explains that much of it first, so a reason is only asked for what is left.
  // A longer limit for these products, a pump off, an above-ground tank or this store replaces the company number.
  const groundOf = (tank: string | null | undefined): string | null =>
    !tank ? null : locationTanks.find((t) => t.location_id === delivery.location_id && t.tank_number.trim() === String(tank).trim())?.ground_type
      ?? extraTanks.find((x) => x.tank_number === tank)?.ground ?? "bgt";
  const usedTanks = delivered.flatMap((c) => (splits[c.compartment_load_id]?.length ? splits[c.compartment_load_id].map((x) => x.tank) : [choice[c.compartment_load_id]]));
  const limit = resolveLimit(settings.delivery_delay_threshold_minutes, "delivery", settings.time_exceptions, {
    productIds: delivered.map((c) => c.product_id), deliveryType: delivery.delivery_type,
    grounds: usedTanks.map(groundOf), locationId: delivery.location_id,
  });
  const limitMin = limit.minutes;
  const outcome = finishIso ? siteOutcome({ arrivedAt: arrivedIso, finishAt: finishIso, recordedDelayMin, limitMin }) : null;
  const milesProblem = (): string | null => {
    if (miles == null) return isLast ? "Enter ending miles." : null;
    if (miles > MAX_ODOMETER) return "That's too many digits for an odometer.";
    if (beginMiles != null && miles < beginMiles) return `Ending miles can't be less than beginning (${beginMiles.toLocaleString("en-US")}).`;
    return null;
  };
  // Opening the last window stamps the finish time (or takes the GPS departure when the
  // truck has already left) and fills the start from the prep allowance.
  const openTimes = () => {
    const nowIso = new Date().toISOString();
    const dep = readGeoDeparture(delivery.delivery_id);
    const finish = dep && Date.parse(dep) <= Date.now() && Date.parse(dep) > Date.parse(arrivedAt) ? dep : nowIso;
    const begin = delivery.begin_at ?? defaultBeginAt(arrivedAt, finish, deliveryOffset(settings));
    setArrivedText(toLocalInput(arrivedAt));
    setFinishText(toLocalInput(finish));
    setBeginText(toLocalInput(begin));
    setReasonId(delivery.delay_reason_id ?? null);
    setNote(delivery.delay_note ?? "");
    setLateAnswer(null);
    setErr(null);
    setWstep("times");
  };

  // ── Tank readings ──────────────────────────────────────────────────────────
  const cur = step ? products[step.productIdx] : null;
  const curName = cur ? productInfo(cur.productId).name : "";
  const closeReadings = () => {
    setStep(null);
    setAllReadings(false);
    saveProgress({ tanks: buildTanks() });
  };
  const fillAfters = (p: (typeof products)[number]) => {
    setReadings((m) => {
      const next = { ...m };
      for (const n of p.tanks) {
        const r = next[n] ?? { before: "", after: "" };
        if (r.after.trim()) continue;
        const v = prefillAfter(numOrNull(r.before), intoTank(n), unit);
        if (v != null) next[n] = { ...r, after: String(v) };
      }
      return next;
    });
  };
  const goBack = () => {
    setStepErr(null);
    if (!step) return;
    if (step.phase === "after") return setStep({ ...step, phase: "before" });
    if (step.productIdx > 0) return setStep({ productIdx: step.productIdx - 1, phase: "after" });
    closeReadings();
  };
  const goNext = () => {
    if (!step || !cur) return;
    if (cur.tanks.length === 0) return setStepErr("Pick a tank for this product first.");
    setStepErr(null);
    if (step.phase === "before") {
      fillAfters(cur);
      return setStep({ ...step, phase: "after" });
    }
    if (step.productIdx < products.length - 1) return setStep({ productIdx: step.productIdx + 1, phase: "before" });
    closeReadings();
  };
  // Every store tank outside the product being entered (After window, behind a tap).
  const otherTanks = cur ? sortTankNames(
    locationTanks.filter((t) => t.location_id === delivery.location_id && t.is_active !== false).map((t) => t.tank_number.trim()).filter((n) => !cur.tanks.includes(n)),
    tankOrder,
  ) : [];
  const stepFields = cur && step
    ? [...cur.tanks, ...(step.phase === "after" && allReadings ? otherTanks : [])].map((n) => ({
        key: `${step.phase}:${n}`,
        label: `Tank ${n}`,
        value: readings[n]?.[step.phase] ?? "",
        onChange: (v: string) => setReading(n, { [step.phase]: v } as Partial<Reading>),
        suffix: unitSuffix,
        decimal: true,
      }))
    : [];
  const curDisc = cur ? discrepancyFor(cur) : null;
  // Gallons each tank sold per hour since the last drop (gallons only).
  const soldLines = cur && step?.phase === "before" && unit === "gallons"
    ? cur.tanks.flatMap((n) => {
        const last = lastTankAfter(n);
        const rate = last ? soldPerHour(last.after, last.at, numOrNull(readings[n]?.before ?? ""), delivery.begin_at ?? arrivedAt) : null;
        return rate == null ? [] : [`Tank ${n} sold about ${Math.round(rate).toLocaleString("en-US")} gal/hr since the last drop`];
      })
    : [];
  const stepFooter = cur && step ? (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
      {step.phase === "before" && (
        <div>
          <div style={{ ...miniLabel, marginBottom: 6 }}>Reading in</div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" style={pill(unit === "gallons")} onClick={() => setUnit("gallons")}>Gallons</button>
            <button type="button" style={pill(unit === "inches")} onClick={() => setUnit("inches")}>Inches</button>
          </div>
        </div>
      )}
      {soldLines.map((l) => <div key={l} style={{ fontSize: 12, color: muted }}>{l}</div>)}
      {step.phase === "after" && otherTanks.length > 0 && (
        <button type="button" onClick={() => setAllReadings((v) => !v)}
          style={{ background: "none", border: "none", padding: 0, textAlign: "left", color: muted, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          {allReadings ? "Hide other tanks" : `Enter all tanks (${otherTanks.length} more) ›`}
        </button>
      )}
      {step.phase === "after" && (curDisc
        ? <DiscrepancyLine d={curDisc} big />
        : unit === "inches"
          ? <div style={{ fontSize: 12, color: muted }}>Inches can&apos;t be compared to the load. Dispatch converts them with the tank chart.</div>
          : null)}
    </div>
  ) : null;
  const stepHint = cur && step
    ? step.phase === "before"
      ? cur.tanks.length > 1 ? `Every ${curName} tank, even ones you're not dropping into.` : undefined
      : unit === "gallons" ? "Prefilled with before + what went in. Fix it to match the receipt." : undefined
    : undefined;

  const waterFields = waterTanks.filter((n) => allTanks.includes(n)).map((n) => ({
    key: `w:${n}`, label: `Tank ${n}`, value: water[n] ?? "", decimal: true, suffix: "in",
    onChange: (v: string) => setWater((m) => ({ ...m, [n]: v })),
  }));
  const waterEntered = waterTanks.filter((n) => allTanks.includes(n) && numOrNull(water[n] ?? "") != null);

  // ── Consignee ──────────────────────────────────────────────────────────────
  const openConsignee = () => {
    setCName(consigneeName);
    setCSig(consigneeSig);
    setCErr(null);
    setConsigneeOpen(true);
  };
  const applyConsignee = () => {
    if (!cName.trim()) return setCErr("Print the consignee's name.");
    if (!cSig) return setCErr("They need to sign.");
    setConsigneeName(cName.trim());
    setConsigneeSig(cSig);
    setConsigneeOpen(false);
  };

  // ── Steps and Finish ───────────────────────────────────────────────────────
  const stepIdx = WSTEPS.findIndex((w) => w.id === wstep);
  const goBackStep = () => {
    setErr(null);
    if (stepIdx > 0) setWstep(WSTEPS[stepIdx - 1].id);
  };
  // Moves forward one step, or says what's still needed.
  const goNextStep = () => {
    setErr(null);
    if (wstep === "tanks") {
      if (unpicked.length) return setErr(`Pick a tank or Retain for C${unpicked.map((c) => c.comp_number).join(", C")}.`);
      if (delivered.length === 0 && retained.length === 0) return setErr("Pick a tank for at least one compartment.");
      for (const c of delivered) {
        const sp = splits[c.compartment_load_id];
        if (sp && sp.length > 1 && Math.abs(sp.reduce((t, x) => t + x.gallons, 0) - gross(c)) > 1) {
          return setErr(`C${c.comp_number}: the gallons in each tank have to add up to ${Math.round(gross(c)).toLocaleString("en-US")}.`);
        }
      }
      return setWstep("details");
    }
    if (wstep === "details") {
      if (settings.require_tank_readings || firstDrop) {
        const missing = products.findIndex((p) => !readingsDone(p));
        if (missing >= 0) {
          setStepErr(firstDrop && !settings.require_tank_readings ? "Required for the first delivery in order to establish tank layout." : "Tank readings are required before you can finish.");
          setStep({ productIdx: missing, phase: "before" });
          return;
        }
      }
      const mp = milesProblem();
      if (mp) return setErr(mp);
      return setWstep("consignee");
    }
    if (wstep === "consignee") {
      if (settings.require_consignee_signature && !consigneeSig) {
        setErr("Get the consignee's signature first.");
        return openConsignee();
      }
      return setWstep("driver");
    }
    if (wstep === "driver") {
      if (signature) setSignedMine(true);
      else if (!signedMine) return setErr("Draw and save your signature as the delivering driver.");
      return openTimes();
    }
  };

  const submit = () => {
    if (finishing) return;
    if (!beginIso || !finishIso) return setErr("Enter both times.");
    const times: StepTimes = { arrivedAt: arrivedIso, beginAt: beginIso, leftAt: finishIso };
    const tp = timesProblem(times);
    if (tp) return setErr(tp);
    const over = outcome?.kind === "over";
    if (over && !lateAnswer) return setErr("Was there a delay? Tap Yes or No.");
    const needReason = over && lateAnswer === "yes";
    if (needReason && !reasonId && !note.trim()) return setErr("Pick a delay reason.");
    // BOLs are scanned at the end of the trip, once the paper is marked up, so this only applies to the last delivery.
    // Required: the trip can't close without every numbered BOL scanned. Otherwise one reminder, then it's the driver's call.
    const bolPolicy = bolFinishPolicy({ isLast, required: settings.require_bol_scan === true, missing: bolMissing.length, warned: bolWarned.current });
    if (bolPolicy !== "ok") {
      const names = bolMissing.map((g) => g.bol).join(", ");
      setSection("bol"); setWstep("details");
      if (bolPolicy === "block") return setErr(`Scan BOL ${names} to close this trip.`);
      bolWarned.current = true;
      return setErr(`BOL ${names} ${bolMissing.length === 1 ? "isn't" : "aren't"} scanned yet. Scan ${bolMissing.length === 1 ? "it" : "them"}, or tap Finish again to go without.`);
    }
    if (retainedAll.length > 0 && !retainNote.trim()) { setSection("tanks"); return setErr("Leave a note for the next driver about the product left aboard."); }
    const toDc = (c: TripCompartmentLoadRow, tank: string | null): DeliveredCompartment => ({
      compartment_load_id: c.compartment_load_id, comp_number: c.comp_number, product_id: c.product_id, tank_number: tank,
    });
    setErr(null);
    setFinishing(true);
    // Never stay on "Finishing…": if the save fails, or nothing answers, say so and let the driver tap Finish again.
    const unstick = (msg: string) => { setFinishing(false); setErr(msg); void logHere("other", "Finish delivery did not complete", { msg, delivery: delivery.delivery_id }); };
    const watchdog = window.setTimeout(() => unstick("Finishing is taking too long. Check your signal and tap Finish again. Everything you entered is kept."), 15000);
    Promise.resolve(onSubmit({
      times,
      delayReasonId: needReason ? reasonId : delivery.delay_reason_id ?? null,
      // No reason asked for because the driver already logged one at the drop: it becomes the delivery's reason.
      delayNote: needReason && !reasonId ? note.trim() || null : delivery.delay_note ?? (recordedDelayMin > 0 && !needReason ? recordedDelayLabels.map((l) => l.replace(/ \d+ min$/, "")).join(", ") || null : null),
      unaccountedMin: over && lateAnswer === "no" && outcome ? outcome.minutes : null,
      delivered: delivered.filter((c) => !partialOf(c)).map((c) => toDc(c, choice[c.compartment_load_id])),
      retained: retainedAll.map((c) => toDc(c, null)),
      retainNote: retainedAll.length > 0 ? retainNote.trim() : null,
      partials: partialRows.map((c): PartialDrop => {
        const p = partialOf(c)!;
        const after = afterPartial(gross(c), c.net_gallons != null ? Number(c.net_gallons) : null, p.gallons);
        return { compartment_load_id: c.compartment_load_id, comp_number: c.comp_number, product_id: c.product_id, tank_number: choice[c.compartment_load_id],
          gallons: p.gallons, estimated: p.estimated, meter_start: p.meterStart, meter_end: p.meterEnd, remaining: after.remaining, net_equiv: after.netEquiv };
      }),
      tanks: buildTanks(),
      tankGround: extraTanks.some((x) => x.ground) ? groundMap() : undefined,
      consigneeName: consigneeName.trim() || null,
      consigneeSignature: consigneeSig,
      signed: !!signature || signedMine,
      signatureSvg: signature,
      endMiles: miles,
      units: { kinds: unitKinds, skipped: unitRows.filter((u) => unitSkips[u.tank]).map((u) => ({ tank_number: u.tank, kind: u.kind, label: u.label, clear: !!unitSkips[u.tank]?.clear && !u.added })), fueled: unitRows.filter((u) => unitGallons(u.tank) > 0 && !u.added).map((u) => u.tank) },
      drCopy: { on: drOn && /^\S+@\S+\.\S+$/.test(drTo.trim()), to: drTo.trim() },
      bioBlends: delivered.filter((c) => bio[c.compartment_load_id] != null)
        .map((c) => ({ compartment_load_id: c.compartment_load_id, bio_blend: null, bio_gallons: parseBio(bio[c.compartment_load_id]) })),
      details: {
        odometer: miles,
        additives,
        additiveNote: additiveNote.trim() || null,
        issues,
        issueNote: issueNote.trim() || null,
        splits: delivered.flatMap((c) => {
          const sp = splits[c.compartment_load_id];
          return sp && sp.length > 1 ? sp.map((x) => ({ comp: c.comp_number, tank: x.tank, gallons: Math.round(x.gallons) })) : [];
        }),
      },
    })).catch((e) => unstick(`Couldn't finish: ${(e as Error)?.message || "try again"}`)).finally(() => window.clearTimeout(watchdog));
  };

  // ── Compartment bars (Planner look, right to left) ─────────────────────────
  const barSlots = useMemo(() => {
    const nums = new Set<number>(trailerComps.map((c) => c.comp_number));
    for (const c of [...rows, ...laterAboard]) nums.add(c.comp_number);
    return [...nums].sort((a, b) => b - a).map((n) => {
      const here = rows.find((c) => c.comp_number === n) ?? null;
      const later = here ? null : laterAboard.find((c) => c.comp_number === n) ?? null;
      const row = here ?? later;
      const max = trailerComps.find((c) => c.comp_number === n)?.max_gallons || (row ? gross(row) : 0) || 1;
      return { n, here, later, max };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trailerComps, rows, laterAboard]);

  const mapComps: MapComp[] = barSlots.map((slot) => {
    const c = slot.here;
    if (!c) {
      const l = slot.later;
      const info = l ? productInfo(l.product_id) : null;
      return {
        id: `x-${slot.n}`, n: slot.n, productId: l?.product_id ?? null, code: info?.code ?? "",
        color: info ? info.hex ?? productColorFor(info.name) : "#888", gallons: l ? gross(l) : 0, max: slot.max,
        retained: false, targets: [], kind: l ? "later" : "empty",
      } as MapComp;
    }
    const info = productInfo(c.product_id);
    return {
      id: c.compartment_load_id, n: c.comp_number, productId: c.product_id, code: info.code,
      color: info.hex ?? productColorFor(info.name), gallons: gross(c), max: slot.max,
      retained: choice[c.compartment_load_id] === RETAIN, targets: targetsFor(c),
      bio: parseBio(bio[c.compartment_load_id]) ?? undefined,
    };
  });
  // Only tanks for products on the trailer get a lid.
  const hauledIds = new Set<string>([...rows, ...laterAboard].map((c) => c.product_id).filter(Boolean) as string[]);
  const mapTanks: MapTank[] = (() => {
    const seen = new Map<string, MapTank>();
    const add = (tank: string, pid: string | null, cap: number | null) => {
      const n = tank.trim();
      if (!n || seen.has(n)) return;
      const info = pid ? productInfo(pid) : null;
      seen.set(n, { tank: n, productId: pid, code: info?.code ?? null, name: info?.name ?? null, color: info ? info.hex ?? productColorFor(info.name) : null, capacity: cap });
    };
    // Tanks for this drop's products (or with no product saved), plus any already linked. The rest open on a tap.
    // Tanks saved for a product that one of these is always allowed in (E15 into regular) count as needed here.
    const neededHere = (pid: string | null) => !pid || productIdsHere.includes(pid) || productIdsHere.some((h) => acceptsProduct(h, pid));
    for (const t of locationTanks) if (t.location_id === delivery.location_id && t.is_active !== false && (showAllTanks || neededHere(t.product_id))) add(t.tank_number, t.product_id, t.capacity_gallons);
    for (const t of extraTanks) if (showAllTanks || neededHere(t.product_id)) add(t.tank_number, t.product_id, null);
    for (const c of rows) for (const x of targetsFor(c)) add(x.tank, c.product_id, null);
    const byName = new Map([...seen.values()].map((m) => [m.tank, m]));
    return sortTankNames([...byName.keys()], tankOrder).map((n) => byName.get(n)!);
  })();

  const hiddenTankCount = locationTanks.filter((t) => t.location_id === delivery.location_id && t.is_active !== false && t.product_id && !productIdsHere.includes(t.product_id) && !productIdsHere.some((h) => acceptsProduct(h, t.product_id))).length;

  // ── Before getting out ─────────────────────────────────────────────────────
  // Hose length is per tank (fills sit at different distances). Tanks for
  // the products aboard first, then any other tank with a length saved.
  const hoseTanks = locationTanks
    .filter((t) => t.location_id === delivery.location_id && (t.hose_length_ft != null || productIdsHere.includes(t.product_id)))
    .sort((a, b) => Number(!productIdsHere.includes(a.product_id)) - Number(!productIdsHere.includes(b.product_id))
      || a.tank_number.localeCompare(b.tank_number, undefined, { numeric: true }));
  const anyHose = hoseTanks.some((t) => t.hose_length_ft != null);
  const notes = location?.notes?.trim() || null;
  const knowCard = (
    <div style={{ ...sectionCard, padding: 0 }}>
      <div style={{ padding: "12px 14px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={miniLabel}>Last drop here</div>
            <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
              {store.loading && !pastDrops.length ? "…" : fmtAgo(lastDropAt, now) ?? "None on record"}
            </div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={miniLabel}>Hose</div>
            {!anyHose ? (
              <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, color: muted }}>Not saved</div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", marginTop: 2 }}>
                {hoseTanks.map((t) => {
                  const info = productInfo(t.product_id);
                  return (
                    <span key={t.tank_id} style={{ fontSize: 14, whiteSpace: "nowrap" }}>
                      <span style={{ color: muted }}>T{t.tank_number}{t.product_id ? ` ${info.code}` : ""} </span>
                      <span style={{ fontWeight: 800, color: t.hose_length_ft == null ? muted : "#fff" }}>
                        {t.hose_length_ft == null ? "–" : `${t.hose_length_ft.toLocaleString("en-US")} ft`}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        {notes
          ? <div style={{ marginTop: 10, fontSize: 14, whiteSpace: "pre-wrap", lineHeight: 1.4 }}>{notes}</div>
          : !anyHose && <div style={{ marginTop: 8, fontSize: 12, color: muted }}>Save hose length per tank and notes in Delivery Locations.</div>}
      </div>
      <div style={{ padding: "8px 14px 12px" }}>
        <div style={{ ...miniLabel, marginBottom: 4 }}>Last load of each product</div>
        {productIdsHere.map((pid) => {
          const info = productInfo(pid);
          const x = lastFor(pid);
          const gal = x?.products.filter((p) => p.productId === pid).reduce((t, p) => t + p.gallons, 0) ?? 0;
          const tanks = x?.tanks.filter((t) => t.productId === pid) ?? [];
          return (
            <div key={pid ?? "none"} style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", flexShrink: 0, background: info.hex ?? productColorFor(info.name), alignSelf: "center" }} />
              <span style={{ fontWeight: 800, width: 44, flexShrink: 0 }}>{info.code}</span>
              {x ? (
                <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                  <span style={{ fontWeight: 700 }}>{x.who}</span>
                  <span style={{ color: muted }}> · {fmtDayTime(x.leftAt)} · {Math.round(gal).toLocaleString("en-US")} gal</span>
                  {tanks.length > 0 && (
                    <span style={{ color: muted }}>
                      {" · "}{tanks.map((t) => `Tank ${t.tankNumber} ${Math.round(t.after).toLocaleString("en-US")}${t.unit === "inches" ? " in" : ""}`).join(", ")} after
                    </span>
                  )}
                </span>
              ) : (
                <span style={{ flex: 1, fontSize: 13, color: muted }}>No drop on record</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const milesInput = (
    <div>
      <div style={{ ...miniLabel, marginBottom: 6 }}>Ending miles{otherPlanned > 0 ? " (optional)" : ""}</div>
      <div style={{ display: "flex", alignItems: "center" }}>
        <input value={odometer} onChange={(e) => { setOdometer(e.target.value.replace(/[^0-9.]/g, "")); setErr(null); }}
          inputMode="decimal" placeholder="Odometer" style={{ ...fieldInput, fontSize: 20, fontWeight: 700, flex: 1, minWidth: 0 }} />
        {matchesTracker(odometer, liveOdometer) && <TrackerCheck size={22} />}
      </div>
      {beginMiles != null && <div style={{ fontSize: 12, color: muted, marginTop: 4 }}>Beginning: {beginMiles.toLocaleString("en-US")}</div>}
    </div>
  );

  // ── Reconcile summaries ────────────────────────────────────────────────────
  const tanksSummary = unpicked.length
    ? { text: `Pick a tank for C${unpicked.map((c) => c.comp_number).join(", C")}`, color: "#fbbf24" }
    : { text: rows.map((c) => `C${c.comp_number}→${choice[c.compartment_load_id] === RETAIN ? "Retain" : `T${choice[c.compartment_load_id]}`}`).join(" · "), color: undefined };
  const readingsCount = products.filter(readingsDone).length;
  const readingsSummary = products.length === 0
    ? "—"
    : readingsCount === products.length
      ? `Entered ✓${waterEntered.length ? " · water" : ""}`
      : settings.require_tank_readings || firstDrop ? "Required" : readingsCount ? `${readingsCount} of ${products.length}` : "Optional";
  const bioComps = delivered.filter((c) => isDieselLike(productInfo(c.product_id).name));
  const bioSummary = bioComps.filter((c) => parseBio(bio[c.compartment_load_id]) != null).map((c) => `C${c.comp_number} ${bioLabel(parseBio(bio[c.compartment_load_id]) as number)}`).join(" · ") || "Tap to enter";
  const bioPicks: BioComp[] = bioComps.map((c) => { const i = productInfo(c.product_id); return { n: c.comp_number, bol: c.bol_number?.trim() || null, gallons: gross(c), color: i.hex ?? productColorFor(i.name), id: c.compartment_load_id, code: i.code, diesel: true, bio: bio[c.compartment_load_id] ?? "" }; });
  const additiveSummary = additives.map(additiveLabel).join(", ") || "None";
  const issueSummary = issues.map(issueLabel).join(", ") || "None";
  const toggle = (id: string) => setSection((s) => (s === id ? null : id));
  const toggleIn = (list: string[], set: (v: string[]) => void, code: string) => set(list.includes(code) ? list.filter((x) => x !== code) : [...list, code]);

  const reasonOptions = reasons.filter((r) => r.kind === "delivery" && r.is_active);
  // The built-in reasons are saved as the note (reason id stays empty); picking "Other" leaves the note to type.
  const builtinMatch = reasonId == null && DROP_DELAY_BUILTINS.includes(note) ? note : null;
  const reasonValue = reasonId ?? (builtinMatch ? `b:${builtinMatch}` : "__other__");
  const reasonPicker = (
    <div style={{ marginTop: 8 }}>
      <div style={{ marginBottom: 8 }}>
        <CustomSelect value={reasonValue} onChange={(v) => {
          if (v === "__other__") { setReasonId(null); setNote(""); }
          else if (v.startsWith("b:")) { setReasonId(null); setNote(v.slice(2)); }
          else setReasonId(v);
        }} options={[
          ...reasonOptions.map((r) => ({ value: r.reason_id, label: r.label })),
          ...DROP_DELAY_BUILTINS.filter((l) => !reasonOptions.some((r) => r.label.toLowerCase() === l.toLowerCase())).map((l) => ({ value: `b:${l}`, label: l })),
          { value: "__other__", label: "Other" },
        ]} />
      </div>
      {reasonId == null && !builtinMatch && (
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What held you up?" style={fieldInput} />
      )}
    </div>
  );
  const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

  const stepper = (
    <div style={{ display: "flex", gap: 4, marginBottom: 12 }}>
      {WSTEPS.map((w, i) => (
        <div key={w.id} style={{ flex: 1, minWidth: 0 }}>
          <div style={{ height: 3, background: i <= stepIdx ? "#fff" : "rgba(255,255,255,0.14)" }} />
          <div style={{ marginTop: 4, fontSize: 10, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
            color: i === stepIdx ? "#fff" : "rgba(255,255,255,0.35)" }}>{w.label}</div>
        </div>
      ))}
    </div>
  );

  const navRow = (nextLabel: string, onNext: () => void, opts?: { nextBusy?: boolean }) => (
    <>
      {err && <div style={{ fontSize: 13, fontWeight: 700, color: "#f87171", margin: "10px 0 8px", textAlign: "center" }}>{err}</div>}
      <div style={{ display: "flex", gap: 10, marginTop: err ? 0 : 14 }}>
        {stepIdx > 0 && (
          <button type="button" onClick={goBackStep}
            style={{ flex: "0 0 30%", padding: "18px 0", borderRadius: 2, border: "1px solid rgba(255,255,255,0.18)", background: "transparent", color: "rgba(255,255,255,0.75)", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>
            ‹ Back
          </button>
        )}
        <button type="button" onClick={onNext} {...busyProps(!!opts?.nextBusy)}
          style={{ ...primaryBtn, flex: 1, fontSize: 18, padding: "18px 0" }}>
          {nextLabel}
        </button>
      </div>
    </>
  );

  const nextLabelFor = (id: WStep) => {
    const n = WSTEPS[WSTEPS.findIndex((w) => w.id === id) + 1];
    return n ? `Next · ${n.label}` : "Next";
  };

  return (
    <FullscreenModal open={open} title={title} onClose={onClose} footer={null}>
      {stepper}

      {wstep === "tanks" && (
        <>
          <div style={{ fontSize: 12, color: muted, margin: "0 2px 10px" }}>
            {pumpOff ? "Pump off" : "Delivery"} · arrived {fmtTime(arrivedAt)}
          </div>
          {companyId && userId && location && (
            <button type="button" onClick={() => setEditStoreOpen(true)}
              style={{ display: "block", margin: "0 0 8px auto", padding: "4px 2px", background: "none", border: "none", color: "#93c5fd", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              Edit store ›
            </button>
          )}
          <div style={{ ...sectionCard, padding: 0 }}>
            <Section title="Store info" summary={notes ? "Notes saved" : anyHose ? "Hose lengths" : "Last drop"} open={section === "know"} onToggle={() => toggle("know")} last>
              {knowCard}
            </Section>
          </div>
          {(unitRows.length > 0 || rows.length > 0) && (
            <NeedsFuelCard units={unitRows} comps={unitCompChoices} fueled={unitGallons} skipped={unitSkips}
              onFuel={fuelUnit} onUndo={undoUnit} onAdd={addUnit}
              onSkip={(t) => setUnitSkips((m) => ({ ...m, [t]: { clear: false } }))} onUnskip={(t) => setUnitSkips((m) => { const { [t]: _d, ...rest } = m; return rest; })}
              onToggleClear={(t) => setUnitSkips((m) => ({ ...m, [t]: { clear: !m[t]?.clear } }))} />
          )}
          <div style={{ ...sectionCard, padding: "14px 10px" }}>
            {rows.length === 0
              ? <div style={{ fontSize: 14, color: muted }}>Nothing aboard for this delivery.</div>
              : (
                <TankMap comps={mapComps} tanks={mapTanks} kind={pumpOff ? "cap" : "dome"} accepts={acceptsProduct}
                  armedId={armedId} splitId={splitId} onArm={setArmedId} onLink={linkComp}
                  onPick={(id) => setPickFor(id)} onSplitStart={(id) => setSplitId((s) => (s === id ? null : id))}
                  onSplitGallons={setSplitGallons} onUnlink={unlinkComp} />
              )}
            {hiddenTankCount > 0 && (
              <button type="button" onClick={() => setShowAllTanks((v) => !v)}
                style={{ display: "block", width: "100%", background: "none", border: "none", color: muted, fontSize: 13, fontWeight: 700, padding: "10px 0 0", cursor: "pointer" }}>
                {showAllTanks ? "Hide other tanks" : `Show other tanks (${hiddenTankCount}) ›`}
              </button>
            )}
          </div>
          {retainedAll.length > 0 && (
            <div style={{ fontSize: 12, color: "#93c5fd", marginBottom: 8, textAlign: "center" }}>
              Retained compartments stay aboard. Finish, then pick the next delivery or Park preloaded.
            </div>
          )}
          {retainedAll.length > 0 && (
            <div style={{ border: "1px solid rgba(251,191,36,0.6)", background: "rgba(251,191,36,0.08)", padding: 12, marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#fbbf24", marginBottom: 6 }}>⚠️ Note for the next driver (required)</div>
              <div style={{ fontSize: 12, color: muted, marginBottom: 8 }}>Shown as a big alert to anyone who takes this trailer. How much is left, where it goes, anything they must know.</div>
              <input value={retainNote} onChange={(e) => setRetainNote(e.target.value)} placeholder={partialRows[0] ? `e.g. About ${Math.round(afterPartial(gross(partialRows[0]), null, partialOf(partialRows[0])!.gallons).remaining).toLocaleString("en-US")} gal ${productInfo(partialRows[0].product_id).code} left in C${partialRows[0].comp_number}` : "e.g. About 2,000 gal ULSD in C1, going to Store 674"} style={fieldInput} />
            </div>
          )}
          {navRow(nextLabelFor("tanks"), goNextStep)}
          {onPark && (
            <button type="button" onClick={onPark}
              style={{ display: "block", margin: "14px auto 0", background: "none", border: "none", color: "#93c5fd", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
              Not dropping here? Park preloaded
            </button>
          )}
        </>
      )}

      {wstep === "details" && (
        <>
          <div style={{ ...miniLabel, margin: "2px 2px 8px" }}>How it went · all optional</div>
          <div style={{ ...sectionCard, padding: 0 }}>
            {companyId && userId && isLast && bolGroups.length > 0 && (
              <Section title="BOL" summary={bolNumbers.length === 0 ? "No BOL number yet" : bolMissing.length === 0 ? `${bolNumbers.length} of ${bolNumbers.length} scanned` : `${bolNumbers.length - bolMissing.length} of ${bolNumbers.length} scanned`}
                summaryColor={bolNumbers.length === 0 ? "#fbbf24" : bolMissing.length > 0 ? (settings.require_bol_scan ? "#f87171" : "#fbbf24") : "#4ade80"}
                open={section === "bol"} onToggle={() => toggle("bol")}>
                <div style={{ fontSize: 13, color: muted, marginBottom: 6 }}>Scan every BOL on this trip now, with your notes and markings on it. Each number gets its own pages.{settings.require_bol_scan ? " Your company requires every BOL scanned to close the trip." : ""}</div>
                {bolGroups.map((g) => {
                  const n = g.bol ? bolPages[g.bol] ?? 0 : 0;
                  return (
                    <button key={g.bol ?? "none"} type="button" disabled={!g.bol} onClick={() => g.bol && setBolFor(g.bol)}
                      style={{ ...rowBtn, padding: "11px 0", opacity: g.bol ? 1 : 0.7, textAlign: "left" }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 800 }}>{g.bol ? `BOL ${g.bol}` : "No BOL number entered"}</div>
                        <div style={{ fontSize: 12, color: muted, fontWeight: 500, marginTop: 2 }}>
                          {[g.supplier, g.pickup, g.products.join(", "), `C${g.comps.join(", C")}`].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 800, color: !g.bol ? muted : n > 0 ? "#4ade80" : "#fbbf24", whiteSpace: "nowrap" }}>
                        {!g.bol ? "Add it at loading" : n > 0 ? `${n} page${n === 1 ? "" : "s"} ✓ · view ›` : "Scan ›"}
                      </span>
                    </button>
                  );
                })}
              </Section>
            )}
            {companyId && userId && isLast && (
              <Section title="COA" summary={coaCount > 0 ? `${coaCount} page${coaCount === 1 ? "" : "s"} ✓` : "Optional"} summaryColor={coaCount > 0 ? "#4ade80" : undefined}
                open={section === "coa"} onToggle={() => toggle("coa")}>
                <div style={{ fontSize: 13, color: muted, marginBottom: 6 }}>Scan the certificate of analysis if the terminal gave you one. It goes in the trip package with the BOL.</div>
                <button type="button" onClick={() => setCoaOpen(true)} style={{ ...rowBtn, padding: "11px 0", textAlign: "left" }}>
                  <div style={{ minWidth: 0, flex: 1, fontWeight: 800 }}>Certificate of analysis</div>
                  <span style={{ fontSize: 13, fontWeight: 800, color: coaCount > 0 ? "#4ade80" : "#fbbf24", whiteSpace: "nowrap" }}>{coaCount > 0 ? "View ›" : "Scan ›"}</span>
                </button>
              </Section>
            )}
            {delivery.location_id && (
              <Section title="Site notes" summary={siteNote.note?.note ? siteNote.note.note.split("\n")[0] : "None"}
                open={section === "notes"} onToggle={() => toggle("notes")}>
                <SiteNotes kind="location" id={delivery.location_id} mode="edit" userId={userId} showAttribution label="If anything changed, update it before you go" />
              </Section>
            )}
            <Section title="Tank readings" summary={readingsSummary}
              summaryColor={firstDrop && readingsCount < products.length ? "#fb923c" : settings.require_tank_readings && readingsCount < products.length ? "#fbbf24" : undefined}
              open={section === "readings"} onToggle={() => toggle("readings")}>
              {products.length === 0 && <div style={{ fontSize: 13, color: muted }}>Pick tanks for the compartments first.</div>}
              {products.map((p, i) => {
                const info = productInfo(p.productId);
                const d = discrepancyFor(p);
                const done = readingsDone(p);
                return (
                  <button key={p.productId ?? `none${i}`} type="button" onClick={() => { setStepErr(null); setStep({ productIdx: i, phase: "before" }); }}
                    style={{ ...rowBtn, display: "block", padding: "10px 0" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 10, height: 10, borderRadius: "50%", background: info.hex ?? productColorFor(info.name), flexShrink: 0 }} />
                      <span style={{ fontSize: 14, fontWeight: 700, flex: 1, minWidth: 0 }}>{info.name}</span>
                      <span style={{ fontSize: 13, color: muted }}>
                        {done ? `${p.tanks.length} tank${p.tanks.length === 1 ? "" : "s"}${unit === "inches" ? " · in" : ""} ✓` : "Enter ›"}
                      </span>
                    </div>
                    {d && <div style={{ marginTop: 4, paddingLeft: 18 }}><DiscrepancyLine d={d} /></div>}
                  </button>
                );
              })}
              {products.length > 0 && (
                <button type="button" onClick={() => { if (waterTanks.length === 0 && allTanks.length === 1) setWaterTanks(allTanks); setWaterOpen(true); }}
                  style={{ ...rowBtn, padding: "10px 0", borderBottom: "none", color: waterEntered.length ? "#60a5fa" : muted, fontSize: 13, fontWeight: 700 }}>
                  {waterEntered.length ? `Water: ${waterEntered.map((n) => `Tank ${n} ${water[n]} in`).join(", ")} ›` : "Water present? Tap to record"}
                </button>
              )}
              {onTicketPhotos && (
                <button type="button" onClick={() => setTicketOpen(true)}
                  style={{ ...rowBtn, padding: "10px 0", borderBottom: "none", color: ticketPhotos > 0 ? "#4ade80" : muted, fontSize: 13, fontWeight: 700 }}>
                  {ticketPhotos > 0 ? `Meter ticket: ${ticketPhotos} photo${ticketPhotos === 1 ? "" : "s"} ✓ ›` : "Meter ticket photo (after the drop) ›"}
                </button>
              )}
            </Section>

            {bioComps.length > 0 && (
              <div style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <button type="button" onClick={() => setBioOpen(true)} style={{ ...rowBtn, borderBottom: "none" }}>
                  <span style={{ fontWeight: 700, flexShrink: 0 }}>Bio blending</span>
                  <span style={{ flex: 1, minWidth: 0, textAlign: "right", fontSize: 13, color: bioComps.some((c) => parseBio(bio[c.compartment_load_id]) != null) ? "#4ade80" : muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{bioSummary}</span>
                  <span style={{ color: muted, flexShrink: 0, width: 12, textAlign: "center" }}>›</span>
                </button>
              </div>
            )}

            <Section title="Additives" summary={additiveSummary} open={section === "add"} onToggle={() => toggle("add")}>
              <Chips options={ADDITIVES} picked={additives} onToggle={(c) => toggleIn(additives, setAdditives, c)} />
              <input value={additiveNote} onChange={(e) => setAdditiveNote(e.target.value)} placeholder="Amount, which tank, product name…"
                style={{ ...fieldInput, marginTop: 8 }} />
            </Section>

            <Section title="Issues at the drop" summary={issueSummary} summaryColor={issues.length ? "#fbbf24" : undefined}
              open={section === "issues"} onToggle={() => toggle("issues")}>
              <Chips options={DELIVERY_ISSUES} picked={issues} onToggle={(c) => toggleIn(issues, setIssues, c)} />
              <textarea value={issueNote} onChange={(e) => setIssueNote(e.target.value)} rows={3} placeholder="What happened"
                style={{ ...fieldInput, marginTop: 8, resize: "vertical", fontFamily: "inherit" }} />
            </Section>

            <Section title="Delivery receipt copy" summary={drOn ? (drTo.trim() || "Add an address") : "Not sent unless you choose"} summaryColor={drOn && !/^\S+@\S+\.\S+$/.test(drTo.trim()) ? "#fbbf24" : undefined}
              open={section === "dr"} onToggle={() => toggle("dr")}>
              <div style={{ fontSize: 13, color: muted, marginBottom: 8 }}>Email the customer a receipt for this delivery: gallons into each tank or unit, times, and any delays at their site. It never shows load details like BOL numbers or suppliers.</div>
              <button type="button" aria-pressed={drOn} onClick={() => setDrOn(!drOn)} style={{ ...pill(drOn), width: "100%", padding: "12px 0", fontSize: 14, marginBottom: 10 }}>{drOn ? "Send a copy to the customer ✓" : "Send a copy to the customer"}</button>
              {drOn && <input value={drTo} onChange={(e) => setDrTo(e.target.value)} placeholder="customer@company.com" inputMode="email" autoCapitalize="none" style={fieldInput} />}
            </Section>

            {isLast && (
              <Section title="Email Order Packet" summary={[emailPkg.on ? "Copy to me" : null, pkgExtraCount ? `${pkgExtraCount} other${pkgExtraCount === 1 ? "" : "s"}` : null].filter(Boolean).join(" + ") || "Not sent unless you choose"}
                open={section === "email"} onToggle={() => toggle("email")}>
                <div style={{ fontSize: 13, color: muted, marginBottom: 8 }}>When the order closes you get one PDF: cover, PTD, every Delivery Receipt, BOLs, then receipts and tickets.</div>
                <button type="button" onClick={() => void emailPkg.setOn(!emailPkg.on)} disabled={emailPkg.on == null}
                  style={{ ...pill(!!emailPkg.on), width: "100%", padding: "12px 0", fontSize: 14, marginBottom: 10 }}>
                  {emailPkg.on ? "Automatic copy to me is ON ✓" : "Send me an automatic copy"}
                </button>
                <div style={{ ...miniLabel, marginBottom: 4 }}>Also send to (up to 3)</div>
                <input value={pkgExtra} onChange={(e) => setPkgExtra(e.target.value)} placeholder="dispatch@company.com, billing@company.com" inputMode="email" autoCapitalize="none"
                  onBlur={() => { try { localStorage.setItem(EXTRA_KEY, pkgExtra.split(/[\s,;]+/).filter(Boolean).slice(0, 3).join(", ")); } catch { /* storage blocked */ } }}
                  style={fieldInput} />
                <div style={{ fontSize: 12, color: muted, marginTop: 6 }}>These addresses get the Order Packet when the order closes. Only your company's approved addresses are accepted.</div>
              </Section>
            )}

            <Section title="Ending miles" summary={miles != null ? <>{miles.toLocaleString("en-US")}{matchesTracker(odometer, liveOdometer) && <TrackerCheck size={15} />}</> : isLast ? "Required" : "—"}
              summaryColor={miles == null && isLast ? "#fbbf24" : undefined}
              open={section === "miles"} onToggle={() => toggle("miles")} last>
              {milesInput}
            </Section>
          </div>
          {navRow(nextLabelFor("details"), goNextStep)}
        </>
      )}

      {wstep === "consignee" && (
        <>
          <div style={{ ...sectionCard, padding: 0 }}>
            <button type="button" onClick={openConsignee} style={{ ...rowBtn, borderBottom: "none", padding: "18px 14px" }}>
              <span style={{
                width: 26, height: 26, borderRadius: "50%", flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
                fontSize: 15, fontWeight: 900,
                background: consigneeSig ? "#22c55e" : "transparent", color: "#000",
                border: consigneeSig ? "none" : "1.5px solid rgba(255,255,255,0.3)",
              }}>
                {consigneeSig ? "✓" : ""}
              </span>
              <span style={{ flex: 1, fontWeight: 700, fontSize: 16 }}>
                Consignee signature{consigneeSig && consigneeName ? ` · ${consigneeName}` : ""}
              </span>
              <span style={{ color: settings.require_consignee_signature && !consigneeSig ? "#fbbf24" : muted, fontSize: 13 }}>
                {consigneeSig ? "Signed · Redo ›" : settings.require_consignee_signature ? "Required ›" : "Optional ›"}
              </span>
            </button>
          </div>
          <div style={{ fontSize: 13, color: muted, textAlign: "center", marginTop: 4 }}>
            Hand the phone to the person receiving the fuel.
          </div>
          {navRow(consigneeSig || settings.require_consignee_signature ? nextLabelFor("consignee") : "Skip · Driver", goNextStep)}
        </>
      )}

      {wstep === "driver" && (
        <>
          <div style={{ ...sectionCard }}>
            <div style={{ ...miniLabel, marginBottom: 8 }}>Delivering driver · {pumpOff ? "pump off" : "delivery"}</div>
            <SignatureAccept savedPath={signature} onSave={onSaveSignature} accepted={signature ? true : signedMine}
              onAccept={(v) => setSignedMine(v)} who="the delivering driver" />
          </div>
          {navRow(nextLabelFor("driver"), goNextStep)}
        </>
      )}

      {wstep === "times" && (
        <>
          <div style={{ ...sectionCard }}>
            <div style={{ ...miniLabel, marginBottom: 6 }}>Check your times</div>
            <div style={{ ...miniLabel, marginBottom: 4 }}>Arrived</div>
            <input type="datetime-local" value={arrivedText} onChange={(e) => setArrivedText(e.target.value)} style={{ ...fieldInput, marginBottom: 4 }} />
            <div style={{ fontSize: 12, color: muted, marginBottom: 12 }}>Forgot to tap Arrive? Set the time you actually got here.</div>
            <div style={{ ...miniLabel, marginBottom: 4 }}>{pumpOff ? "Pump off began" : "Delivery began"}</div>
            <input type="datetime-local" value={beginText} onChange={(e) => setBeginText(e.target.value)} style={{ ...fieldInput, marginBottom: 12 }} />
            <div style={{ ...miniLabel, marginBottom: 4 }}>Finished</div>
            <input type="datetime-local" value={finishText} onChange={(e) => setFinishText(e.target.value)} style={fieldInput} />
          </div>

          {recordedDelayMin > 0 && (
            <div style={{ fontSize: 13, color: muted, textAlign: "center", margin: "0 0 6px" }}>
              Delay you logged: {recordedDelayLabels.join(", ") || `${recordedDelayMin} min`}
            </div>
          )}
          {outcome && outcome.kind === "within" && (
            <div style={{ fontSize: 14, fontWeight: 700, color: "#22c55e", textAlign: "center", margin: "4px 0 6px" }}>
              {outcome.minutes > 0 ? `Within the ${fmtMin(limitMin)} limit by ${fmtMin(outcome.minutes)}` : `Right at the ${fmtMin(limitMin)} limit`}
            </div>
          )}
          {outcome && outcome.kind === "over" && (
            <div style={{ ...sectionCard }}>
              <div style={{ fontSize: 15, color: "#fff", lineHeight: 1.45 }}>
                Total time here was over the {fmtMin(limitMin)} limit{limit.because ? " (extended for this stop)" : ""} by <b>{fmtMin(outcome.minutes)}</b>{recordedDelayMin > 0 ? `, even after the ${fmtMin(recordedDelayMin)} you logged` : ""}.
                {recordedDelayMin > 0 ? "Was there more delay?" : "Was there a delay?"}
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                <button type="button" style={{ ...pill(lateAnswer === "yes"), flex: 1, padding: "12px 0", fontSize: 15 }} onClick={() => setLateAnswer("yes")}>Yes</button>
                <button type="button" style={{ ...pill(lateAnswer === "no"), flex: 1, padding: "12px 0", fontSize: 15 }} onClick={() => setLateAnswer("no")}>No</button>
              </div>
              {lateAnswer === "yes" && reasonPicker}
            </div>
          )}

          {navRow(finishing ? "Finishing…" : nextLeg ? "Finish · Next Leg" : "Finish", submit, { nextBusy: finishing })}
        </>
      )}

      {/* Drop-into picker */}
      {pickRow && pickInfo && (
        <OptionCard title={`C${pickRow.comp_number} · ${pickInfo.code} · drop into`} dotColor={pickInfo.hex ?? productColorFor(pickInfo.name)} onClose={() => setPickFor(null)}>
          {pickTanks.length === 0 && <div style={{ fontSize: 13, color: muted }}>No saved {pickInfo.name} tank here yet.</div>}
          <button type="button" onClick={() => setPartialMode((v) => !v)}
            style={{ ...optionBtn, color: partialMode ? "#000" : "#fbbf24", background: partialMode ? "#fbbf24" : optionBtn.background, borderColor: "rgba(251,191,36,0.6)" }}>
            {partialMode ? "Dropping only part ✓" : "Drop only part of it"}
            <div style={{ fontSize: 12, fontWeight: 500, color: partialMode ? "#000" : muted, marginTop: 2 }}>{partialMode ? "Pick the tank, then enter what went in" : "Wet hose or a partial drop. The rest stays aboard."}</div>
          </button>
          <TankPickList names={pickTanks} selected={choice[pickRow.compartment_load_id]} style={optionBtn} selectedBorder={optionBtn.border as string}
            label={(n) => (/^\d+$/.test(n) ? `Tank ${n}` : n)}
            onChoose={(n) => {
              const id = pickRow.compartment_load_id;
              const tp = tankProduct(n);
              if (tp && pickRow.product_id && tp !== pickRow.product_id && !partialMode) { setPickFor(null); setCrossAsk({ id, tank: n, split: false }); return; }
              choose(id, n);
              if (partialMode) { const old = partials[id]; setPGal(old ? String(old.gallons) : ""); setPMs(old?.meterStart != null ? String(old.meterStart) : ""); setPMe(old?.meterEnd != null ? String(old.meterEnd) : ""); setPErr(null); setPartialFor(id); setPartialMode(false); }
            }} onReorder={reorderTanks} />
          <button type="button" onClick={() => { setNewTankFor(pickRow.compartment_load_id); setNewTankText(""); setPickFor(null); }}
            style={{ ...optionBtn, fontWeight: 600, color: "rgba(255,255,255,0.75)" }}>
            + Other tank #
          </button>
          <button type="button" onClick={() => choose(pickRow.compartment_load_id, RETAIN)}
            style={{ ...optionBtn, color: "#93c5fd", borderColor: choice[pickRow.compartment_load_id] === RETAIN ? "#93c5fd" : "rgba(147,197,253,0.35)" }}>
            Retain on trailer
            <div style={{ fontSize: 12, fontWeight: 500, color: muted, marginTop: 2 }}>Keep it aboard for the next leg</div>
          </button>
        </OptionCard>
      )}

      <ValueEntryOverlay
        open={!!partialFor}
        title="Drop part of it"
        hint={(() => {
          const c = partialFor ? rows.find((x) => x.compartment_load_id === partialFor) : null;
          return c ? `C${c.comp_number} has about ${Math.round(gross(c)).toLocaleString("en-US")} gal. Enter the gallons dropped, or the meter readings (wet hose). Meter readings win.` : "";
        })()}
        error={pErr ?? undefined}
        fields={[
          { key: "g", label: "Gallons dropped (about is fine)", value: pGal, onChange: setPGal, decimal: false, showLabel: true },
          { key: "ms", label: "Meter start", value: pMs, onChange: setPMs, decimal: true, showLabel: true },
          { key: "me", label: "Meter end", value: pMe, onChange: setPMe, decimal: true, showLabel: true },
        ]}
        cancelLabel="Cancel"
        submitLabel="Use"
        onCancel={() => setPartialFor(null)}
        onSubmit={() => {
          const id = partialFor;
          const c = id ? rows.find((x) => x.compartment_load_id === id) : null;
          if (!id || !c) return setPartialFor(null);
          const e = partialEntry({ gallons: pGal, meterStart: pMs, meterEnd: pMe });
          if ("error" in e) return setPErr(e.error);
          if (e.gallons >= gross(c)) return setPErr("That is all of it. Pick the tank without \"only part\" to drop it all.");
          setPartials((m) => ({ ...m, [id]: { gallons: e.gallons, estimated: e.estimated, meterStart: e.meterStart, meterEnd: e.meterEnd } }));
          setSplits((m) => { if (!m[id]) return m; const { [id]: _d, ...rest } = m; return rest; });
          setPartialFor(null);
        }}
      />

      <ValueEntryOverlay
        open={!!newTankFor}
        title="Tank number"
        fields={[{ key: "t", label: "Tank", value: newTankText, onChange: setNewTankText, text: true }]}
        onCancel={() => { setNewTankFor(null); setNewTankGround(""); setNewTankErr(null); }}
        submitLabel="Use"
        onSubmit={addNewTank}
        error={newTankErr}
        footer={
          <div role="group" aria-label="Above or below ground" style={{ display: "flex", gap: 8 }}>
            {GROUND_OPTIONS.map((g) => (
              <button key={g.value} type="button" aria-pressed={newTankGround === g.value} onClick={() => { setNewTankGround(g.value); setNewTankErr(null); }}
                style={{ ...pill(newTankGround === g.value), flex: 1, padding: "12px 0", fontSize: 14 }}>
                {g.label}<span style={{ display: "block", fontSize: 11, fontWeight: 500, opacity: 0.75 }}>{groundLabel(g.value)}</span>
              </button>
            ))}
          </div>
        }
      />

      <ValueEntryOverlay
        open={!!cur && !!step}
        title={cur && step ? `${curName}${cur.tanks.length === 1 ? ` · Tank ${cur.tanks[0]}` : ""} · ${step.phase === "before" ? "Before" : "After"}` : ""}
        dotColor={cur ? productInfo(cur.productId).hex ?? productColorFor(curName) : undefined}
        fields={stepFields}
        footer={stepFooter}
        hint={stepHint}
        error={stepErr}
        cancelLabel={step && (step.phase === "after" || step.productIdx > 0) ? "‹ Back" : "Close"}
        onCancel={goBack}
        submitLabel={step && step.phase === "after" && step.productIdx === products.length - 1 ? "Done" : "Next"}
        onSubmit={goNext}
      />

      {crossAsk && (() => {
        const row = rows.find((c) => c.compartment_load_id === crossAsk.id);
        const from = row ? productInfo(row.product_id).name : "";
        const into = productInfo(tankProduct(crossAsk.tank)).name;
        const btn: React.CSSProperties = { width: "100%", padding: "14px 16px", borderRadius: 2, marginTop: 8, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 15, fontWeight: 800, cursor: "pointer" };
        return (
          <div style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ background: "#151515", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 2, padding: 20, maxWidth: 360, width: "100%" }}>
              <div style={{ fontWeight: 900, fontSize: 16, marginBottom: 6 }}>Drop {from} into Tank {crossAsk.tank}?</div>
              <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", lineHeight: 1.5 }}>Tank {crossAsk.tank} is saved as {into}. {from} is always allowed in it. The delivery records it that way.</div>
              <button type="button" style={{ ...btn, background: "#fff", color: "#000" }} onClick={() => { const a = crossAsk; setCrossAsk(null); if (a.split) { setSplitId(a.id); } linkComp(a.id, a.tank, true); }}>Drop it here</button>
              <button type="button" style={btn} onClick={() => setCrossAsk(null)}>Cancel</button>
            </div>
          </div>
        );
      })()}

      <BioBlendSheet open={bioOpen} comps={bioPicks}
          onSave={(m) => setBio((cur) => { const next = { ...cur }; for (const c of bioComps) next[c.compartment_load_id] = m[c.compartment_load_id] != null ? String(m[c.compartment_load_id]) : ""; return next; })}
          onClose={() => setBioOpen(false)} />

      {companyId && userId && (
        <BolPagesSheet open={!!bolFor} bol={bolFor} tripId={delivery.trip_id} companyId={companyId} userId={userId}
          onClose={() => setBolFor(null)} onChanged={() => void loadBolPages()} />
      )}
      {companyId && userId && (
        <BolPagesSheet open={coaOpen} bol={null} purpose="coa" tripId={delivery.trip_id} companyId={companyId} userId={userId}
          onClose={() => setCoaOpen(false)} onChanged={() => void loadCoaPages()} />
      )}

      {onTicketPhotos && (
        <CaptureSheet open={ticketOpen} purpose="tank_ticket" title="Meter ticket" companyId={companyId} userId={userId} refType="delivery" refId={delivery.delivery_id}
          onDone={(r) => { onTicketPhotos(r.paths); setTicketOpen(false); }} onClose={() => setTicketOpen(false)} />
      )}

      <ValueEntryOverlay
        open={waterOpen}
        title="Water (inches)"
        fields={waterFields}
        footer={
          <div style={{ width: "100%" }}>
            <div style={{ ...miniLabel, marginBottom: 6 }}>Tanks with water</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {allTanks.map((n) => {
                const on = waterTanks.includes(n);
                return (
                  <button key={n} type="button" style={pill(on)} onClick={() => setWaterTanks((ts) => (on ? ts.filter((x) => x !== n) : [...ts, n]))}>
                    Tank {n}
                  </button>
                );
              })}
            </div>
            {allTanks.length === 0 && <div style={{ fontSize: 12, color: muted }}>Pick tanks for the compartments first.</div>}
            {waterTanks.length > 0 && (
              <button type="button" onClick={() => { setWaterTanks([]); setWater({}); setWaterOpen(false); saveProgress({ tanks: buildTanks() }); }}
                style={{ marginTop: 10, background: "transparent", border: "none", padding: 0, color: muted, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                No water after all, clear it
              </button>
            )}
          </div>
        }
        cancelLabel="Close"
        onCancel={() => setWaterOpen(false)}
        submitLabel="Done"
        onSubmit={() => { setWaterOpen(false); saveProgress({ tanks: buildTanks() }); }}
      />

      {/* Consignee signature: a card in portrait, the whole screen sideways */}
      {consigneeOpen && (
        <div onClick={() => setConsigneeOpen(false)} style={{
          position: "fixed", inset: 0, zIndex: 520, background: "rgba(0,0,0,0.7)",
          display: "flex", alignItems: landscape ? "stretch" : "flex-start", justifyContent: "center",
          padding: landscape ? 0 : 24, paddingTop: landscape ? 0 : "calc(env(safe-area-inset-top, 0px) + 24px)",
        }}>
          <div onClick={(e) => e.stopPropagation()} style={{
            width: "100%", maxWidth: landscape ? "none" : 420, boxSizing: "border-box",
            background: "#161616", border: landscape ? "none" : "1px solid rgba(255,255,255,0.12)", borderRadius: landscape ? 0 : 2,
            padding: landscape ? "calc(env(safe-area-inset-top, 0px) + 10px) calc(env(safe-area-inset-right, 0px) + 16px) 10px calc(env(safe-area-inset-left, 0px) + 16px)" : 20,
            display: "flex", flexDirection: "column", gap: 10, overflowY: "auto",
          }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.45)", letterSpacing: 0.4, textTransform: "uppercase", whiteSpace: "nowrap" }}>Consignee</div>
              <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Printed name"
                style={{ ...fieldInput, flex: 1, padding: "8px 10px", fontSize: 16 }} />
            </div>
            <SignaturePad key={consigneeOpen ? "open" : "closed"} onChange={onCSig} fill={landscape} initial={consigneeSig} />
            {!landscape && <div style={{ fontSize: 11, color: muted }}>Turn the phone sideways for a bigger pad.</div>}
            {cErr && <div style={{ fontSize: 13, fontWeight: 700, color: "#f87171" }}>{cErr}</div>}
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" onClick={() => setConsigneeOpen(false)} style={{ flex: 1, padding: "12px 0", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "transparent", color: "rgba(255,255,255,0.65)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                Cancel
              </button>
              {consigneeSig && (
                <button type="button" onClick={() => { setConsigneeName(""); setConsigneeSig(null); setConsigneeOpen(false); }}
                  style={{ flex: 1, padding: "12px 0", borderRadius: 2, border: "1px solid rgba(248,113,113,0.5)", background: "transparent", color: "#f87171", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                  Remove
                </button>
              )}
              <button type="button" onClick={applyConsignee} style={{ flex: 1, padding: "12px 0", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
      {companyId && userId && location && (
        <FullscreenModal open={editStoreOpen} title="Edit store" onClose={() => setEditStoreOpen(false)} footer={null}>
          <LocationEditor
            key={location.location_id}
            companyId={companyId}
            userId={userId}
            location={location}
            tanks={locationTanks}
            existing={allLocations}
            products={productCatalog}
            onSaved={() => { onLocationChanged?.(); setEditStoreOpen(false); }}
            onRetired={() => { onLocationChanged?.(); setEditStoreOpen(false); }}
          />
        </FullscreenModal>
      )}
    </FullscreenModal>
  );
}

const rowBtn: React.CSSProperties = {
  width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 10,
  background: "transparent", border: "none", borderBottom: "1px solid rgba(255,255,255,0.06)",
  padding: "14px 14px", color: "#fff", fontSize: 14, cursor: "pointer",
};
