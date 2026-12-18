"use client";
// app/planner/components/equipment/ComboDetailSheet.tsx
//
// The pop-out for a tapped combo. Truck first (unit number with its file link, anything expiring, the
// Geotab link), then the trailer, then the pair's tare and target. Three buttons at the bottom: Drop/Swap, STUD, + New Doc. The buttons are the host's
// to wire, since what they do depends on where the board is opened.

import React, { useEffect, useState } from "react";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { supabase } from "@/lib/supabase/client";
import { useUnitAlerts } from "../../hooks/useDashboardCards";
import { DARK_EXP_COLOR } from "../../cards/cardTheme";
import type { TrackUnit } from "@/lib/equipment/trackList";
import { PRIMARY_BTN as primaryBtn, SECONDARY_BTN as secondaryBtn } from "@/lib/ui/look";
import { CameraButton } from "./AddDocumentSheet";
import { TelematicsLink } from "./TelematicsPanel";
import { fleetStatusColor, fleetStatusLabel } from "../../modals/EquipmentStatusModal";
import { storyLine } from "@/lib/equipment/statusStoryLogic";
import { fetchTruckReading, type TruckReading } from "@/lib/telematics/useTruckReading";
import { ageText } from "@/lib/equipment/trackFormat";

const MUTED = "rgba(255,255,255,0.5)";
const card: React.CSSProperties = { border: "1px solid rgba(255,255,255,0.14)", padding: 14, marginBottom: 12 };
const label: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: MUTED };

type NowInfo = { driver: string | null; driverAt: string | null; openTrip: string | null };
const OPEN_TRIP: Record<string, string> = { draft: "On a trip, not started loading", loading: "Loading", in_transit: "En route", delivering: "Delivering", parked: "Parked preloaded" };

/** What the unit is doing now and who last had it: the open trip on it, else who parked it, else the newest trip. */
function useUnitNow(kind: "truck" | "trailer", id: string): NowInfo | null {
  const [now, setNow] = useState<NowInfo | null>(null);
  useEffect(() => {
    let alive = true;
    setNow(null);
    void (async () => {
      try {
        const col = kind === "truck" ? "truck_id" : "trailer_id";
        const [park, trips] = await Promise.all([
          supabase.from("equipment_parks").select("parked_by, parked_at").eq("unit_kind", kind).eq("unit_id", id).maybeSingle(),
          supabase.from("trips").select("driver_id, status, started_at").eq(col, id).order("started_at", { ascending: false }).limit(5),
        ]);
        const rows = (trips.data ?? []) as { driver_id: string | null; status: string; started_at: string | null }[];
        const open = rows.find((r) => OPEN_TRIP[r.status]);
        const p = park.data as { parked_by: string | null; parked_at: string | null } | null;
        const last = rows[0];
        const who = open?.driver_id ?? p?.parked_by ?? last?.driver_id ?? null;
        const at = open ? open.started_at : p?.parked_by ? p.parked_at : last?.started_at ?? null;
        let driver: string | null = null;
        if (who) {
          const { data } = await supabase.rpc("get_display_names_full", { p_user_ids: [who] });
          driver = ((data ?? []) as { display_name: string | null }[])[0]?.display_name ?? null;
        }
        if (alive) setNow({ driver, driverAt: at, openTrip: open ? OPEN_TRIP[open.status] : null });
      } catch { if (alive) setNow({ driver: null, driverAt: null, openTrip: null }); }
    })();
    return () => { alive = false; };
  }, [kind, id]);
  return now;
}

/** What the unit (or the pair, which is one unit as far as status goes) is doing: the driver line, and anything extra worth a line. */
function statusText(truck: TrackUnit | null, trailer: TrackUnit | null): { text: string; color: string } {
  const u = truck?.statusCode ? truck : trailer?.statusCode ? trailer : truck ?? trailer;
  if (!u) return { text: "", color: "#fff" };
  const label = u.statusCode ? fleetStatusLabel(u.statusCode) || u.statusCode : "No status set";
  // A trailer is never a bobtail, and neither is a truck with a trailer on it.
  const sub = u.subStatus && !(trailer && /bobtail/i.test(u.subStatus)) ? u.subStatus : null;
  return { text: `${label}${sub ? ` · ${sub}` : ""}`, color: u.statusCode ? fleetStatusColor(u.statusCode) : "#fff" };
}

function NowRow({ truck, trailer, holderLabel }: { truck: TrackUnit | null; trailer: TrackUnit | null; holderLabel: string | null }) {
  const lead = truck ?? trailer!;
  const kind: "truck" | "trailer" = truck ? "truck" : "trailer";
  const now = useUnitNow(kind, lead.id);
  // For a truck, Geotab is the source of truth for where it is, who last drove it and what is hooked to it.
  const [geo, setGeo] = useState<TruckReading | null>(null);
  useEffect(() => {
    if (!truck) return;
    let alive = true;
    setGeo(null);
    void fetchTruckReading(truck.id).then((r) => { if (alive) setGeo(r); });
    return () => { alive = false; };
  }, [truck?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const geoDriver = geo ? (geo.driverName ?? geo.lastDriver?.name ?? null) : null;
  const geoPlace = geo ? [geo.city, geo.state].filter(Boolean).join(", ") : "";
  const hooked = geo?.geotabTrailers ?? [];
  const partnerName = trailer?.name ?? null;
  const mismatch = !!(truck && geo && partnerName && geo.trailerKnown !== false && !hooked.some((t) => t.name.trim().toLowerCase() === partnerName.trim().toLowerCase()));
  const bobtail = !!(truck && !trailer && geo?.trailerKnown && hooked.length === 0);
  const driver = geoDriver ?? now?.driver ?? null;
  const driverWord = geoDriver ? (geo?.driverName ? "Driver" : "Last driver") : now?.openTrip ? "Driver" : "Last driver";
  const unit = lead;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, fontSize: 13, color: MUTED }}>
        <span>{holderLabel ?? unit.statusNotes ?? ""}</span>
        <span style={{ textAlign: "right" }}>
          {driver ? <>{driverWord}: <b style={{ color: "#fff" }}>{driver}</b>{geoDriver ? " · Geotab" : ""}</>
            : now == null && !geo ? "Looking up the last driver…" : "No driver on record"}
        </span>
      </div>
      {now?.openTrip && <div style={{ fontSize: 14, fontWeight: 700, marginTop: 6 }}>{now.openTrip}</div>}
      {unit.statusLocation && <div style={{ fontSize: 13, marginTop: 4 }}>At <b>{unit.statusLocation}</b>{unit.statusUpdatedAt ? <span style={{ color: MUTED }}> · {storyLine("", { byName: null, at: unit.statusUpdatedAt, source: null })}</span> : null}</div>}
      {holderLabel && unit.statusNotes && <div style={{ fontSize: 13, marginTop: 4, color: "rgba(255,255,255,0.75)" }}>{unit.statusNotes}</div>}
      {geo && (geoPlace || geo.lat != null) && <div style={{ fontSize: 13, marginTop: 4 }}>Now: <b>{geoPlace || "Position found"}</b><span style={{ color: MUTED }}> · Geotab {ageText(geo.at)}</span></div>}
      {bobtail && <div style={{ fontSize: 14, fontWeight: 800, marginTop: 4, color: "#60a5fa" }}>Bobtail</div>}
      {mismatch && hooked.length > 0 && <div style={{ fontSize: 12, color: "#fb923c", marginTop: 4 }}>Geotab shows {hooked.map((t) => t.name).join(", ")} hooked to this truck, not {partnerName}.</div>}
    </div>
  );
}

function UnitSection({ kind, unit, companyId, onOpenFile }: { kind: "truck" | "trailer"; unit: TrackUnit; companyId: string; onOpenFile: () => void }) {
  const alerts = useUnitAlerts(kind, unit.id, companyId);
  const permits = alerts.alerts.filter((a) => a.kind === "permit");
  return (
    <div style={card}>
      <div style={label}>{kind === "truck" ? "Truck" : "Trailer"}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, margin: "6px 0 10px" }}>
        <div style={{ fontSize: 24, fontWeight: 900 }}>{unit.name}</div>
        <button type="button" onClick={onOpenFile} style={{ background: "none", border: "none", padding: 0, color: "#93c5fd", fontWeight: 800, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>
          Open {kind} file ›
        </button>
      </div>
      <div style={label}>Expiring</div>
      {permits.length === 0 ? (
        <div style={{ fontSize: 13, color: MUTED, marginTop: 4 }}>Nothing expiring in the next 30 days.</div>
      ) : permits.map((a, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "4px 0", fontSize: 14, color: DARK_EXP_COLOR[a.state] }}>
          <span style={{ fontWeight: 800 }}>{a.name}</span><span>{a.detail}</span>
        </div>
      ))}
      {kind === "truck" && (
        <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 10 }}>
          <TelematicsLink companyId={companyId} truckId={unit.id} truckName={unit.name} />
        </div>
      )}
    </div>
  );
}

/** Tare and target of the coupled pair: the weights the Planner works from. */
function useComboWeights(truckId: string | null, trailerId: string | null): { tare: number | null; target: number | null } | null {
  const [w, setW] = useState<{ tare: number | null; target: number | null } | null>(null);
  useEffect(() => {
    if (!truckId || !trailerId) { setW(null); return; }
    let alive = true;
    void (async () => {
      try {
        const { data } = await supabase.from("equipment_combos").select("tare_lbs, target_weight, active, created_at").eq("truck_id", truckId).eq("trailer_id", trailerId).order("active", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
        const r = data as { tare_lbs: number | null; target_weight: number | null } | null;
        if (alive) setW(r ? { tare: r.tare_lbs == null ? null : Number(r.tare_lbs), target: r.target_weight == null ? null : Number(r.target_weight) } : null);
      } catch { if (alive) setW(null); }
    })();
    return () => { alive = false; };
  }, [truckId, trailerId]);
  return w;
}

export function ComboDetailSheet({ open, onClose, companyId, truck, trailer, holderLabel, onOpenFile, onDropSwap, onStud, onDocCaptured, primaryLabel = "Drop / Swap", secondSeat }: {
  /** Attach as the second seat of a truck someone else is driving (shown only then). */
  secondSeat?: () => void;
  open: boolean; onClose: () => void; companyId: string;
  /** A combo passes both; a loose unit passes just its own. */
  truck: TrackUnit | null; trailer: TrackUnit | null;
  primaryLabel?: string;
  /** "In use by Seth Perry", or null when nobody holds it. */
  holderLabel: string | null;
  onOpenFile: (kind: "truck" | "trailer") => void;
  onDropSwap: () => void; onStud: () => void;
  /** + New Doc opens the camera straight away; this gets the photos and which unit they are for. */
  onDocCaptured: (kind: "truck" | "trailer", files: File[]) => void;
}) {
  const [chooseUnit, setChooseUnit] = useState(false);
  const st = statusText(truck, trailer);
  const weights = useComboWeights(truck?.id ?? null, trailer?.id ?? null);
  const docBtn = { ...secondaryBtn, padding: "14px 4px", fontSize: 13, display: "block", textAlign: "center" as const, boxSizing: "border-box" as const };
  return (
    <FullscreenModal open={open} onClose={onClose} title={[truck?.name, trailer?.name].filter(Boolean).join(" / ")} footer={null}
      headerRight={st.text ? <span style={{ fontSize: 13, fontWeight: 900, color: st.color, whiteSpace: "nowrap" }}>● {st.text}</span> : undefined}>
      {(truck || trailer) && <NowRow truck={truck} trailer={trailer} holderLabel={holderLabel} />}
      {truck && <UnitSection kind="truck" unit={truck} companyId={companyId} onOpenFile={() => onOpenFile("truck")} />}
      {trailer && <UnitSection kind="trailer" unit={trailer} companyId={companyId} onOpenFile={() => onOpenFile("trailer")} />}
      {truck && trailer && weights && (weights.tare != null || weights.target != null) && (
        <div style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 12 }}>
          <span style={label}>Tare / Target</span>
          <span style={{ fontSize: 16, fontWeight: 900 }}>
            {weights.tare != null ? weights.tare.toLocaleString() : "—"} / {weights.target != null ? weights.target.toLocaleString() : "—"} <span style={{ fontSize: 12, fontWeight: 600, color: MUTED }}>lbs</span>
          </span>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 4 }}>
        <button type="button" onClick={onDropSwap} style={{ ...primaryBtn, padding: "14px 4px", fontSize: 13 }}>{primaryLabel}</button>
        <button type="button" onClick={onStud} style={{ ...secondaryBtn, padding: "14px 4px", fontSize: 13 }}>STUD</button>
        {truck && trailer ? (
          <button type="button" onClick={() => setChooseUnit(true)} style={{ ...secondaryBtn, padding: "14px 4px", fontSize: 13 }}>+ New Doc</button>
        ) : (
          <CameraButton onFile={(f) => onDocCaptured(truck ? "truck" : "trailer", f)} style={docBtn}>+ New Doc</CameraButton>
        )}
      </div>
      {secondSeat && <button type="button" onClick={secondSeat} style={{ ...secondaryBtn, width: "100%", marginTop: 10 }}>Join as second seat</button>}
      <button type="button" onClick={onClose} style={{ ...secondaryBtn, width: "100%", marginTop: 10 }}>Close</button>
      {chooseUnit && truck && trailer && (
        <div style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#151515", border: "1px solid rgba(255,255,255,0.12)", padding: 20, maxWidth: 360, width: "100%" }}>
            <div style={{ fontWeight: 900, fontSize: 16, marginBottom: 4 }}>Document for which unit?</div>
            <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.6, marginBottom: 16 }}>Pick one and the camera opens.</div>
            <CameraButton onFile={(f) => { setChooseUnit(false); onDocCaptured("truck", f); }} style={{ ...docBtn, textAlign: "left", padding: "16px 18px", fontSize: 16, marginBottom: 10 }}>Truck · {truck.name}</CameraButton>
            <CameraButton onFile={(f) => { setChooseUnit(false); onDocCaptured("trailer", f); }} style={{ ...docBtn, textAlign: "left", padding: "16px 18px", fontSize: 16, marginBottom: 10 }}>Trailer · {trailer.name}</CameraButton>
            <button type="button" onClick={() => setChooseUnit(false)} style={{ ...secondaryBtn, width: "100%" }}>Cancel</button>
          </div>
        </div>
      )}
    </FullscreenModal>
  );
}
