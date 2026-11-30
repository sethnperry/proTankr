"use client";
// app/planner/components/trip/LocationPicker.tsx
//
// The one delivery-location list. Used to pick a delivery (the left three quarters of a card selects it)
// and, with no onPick (the Delivery Locations page), to manage them (the whole card opens it). The right
// quarter of every card opens the editor. "Showing Tampa, FL · Change" narrows State > County > City,
// the search box finds a store by number, name or city anywhere, and "+ New location" adds one.

import { loadCityStars, saveCityStars, cityStarKey } from "@/lib/favorites/cityStars";
import React, { useEffect, useMemo, useState } from "react";
import { AreaChooser } from "./AreaChooser";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import {
  byNumberThenName,
  defaultLocationCity,
  filterLocations,
  locationTitle,
  nearbyPlaces,
  placeKindLabel,
  type DeliveryLocation,
  type LatLon,
  type LocationTank,
  type PlaceKind,
  kindsOf,
  placeKindsLabel,
} from "@/lib/trips/deliveryLocations";
import { cityOptions, inArea, type AreaPick } from "@/lib/trips/areaTree";
import { stateName } from "@/lib/geo/usStates";
import type { DeliveryDestination } from "@/lib/trips/tripFlow";
import { useProductsCatalog } from "@/lib/queries/useProductsCatalog";
import { linkBtn } from "./tripUi";
import { CAPS, FIELD, HAIR, MUTE, PANEL } from "./deliveryUi";
import { LocationEditor } from "./LocationEditor";

const PAGE = 60;
// At or under this many saved locations the picker lists them directly instead of asking for a city first.
const FEW_LOCATIONS = 8;

export function LocationBrowser({
  origin = null, locations: allLocations, tanks = [], companyId, userId, onPick, onChanged, selectedLocationId = null, onToggleStar, kinds,
}: {
  origin?: LatLon | null;
  locations: DeliveryLocation[];
  tanks?: LocationTank[];
  companyId: string | null;
  userId: string | null;
  /** Select a delivery. Without it (the manage page) the whole card opens the editor. */
  onPick?: (to: DeliveryDestination) => void;
  /** After a location is added, edited or retired, so the caller can reload its list. */
  onChanged?: () => void;
  selectedLocationId?: string | null;
  /** Only these kinds of place (default: all). A delivery picks stores; freight and terminal work can pick a yard or a shop. */
  kinds?: PlaceKind[];
  /** Star or unstar a location (kept per driver). */
  onToggleStar?: (locationId: string, star: boolean) => void | Promise<void>;
}) {
  const locations = useMemo(() => (kinds ? allLocations.filter((l) => kindsOf(l).some((k) => kinds.includes(k))) : allLocations), [allLocations, kinds]);
  const [area, setArea] = useState<AreaPick | null>(null);
  const [areaOpen, setAreaOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [showAll, setShowAll] = useState(false);
  // Picking a delivery opens on the starred locations only; Filter opens the full search and the city lists.
  const [filterOpen, setFilterOpen] = useState(false);
  const [citiesOpen, setCitiesOpen] = useState(false);
  // Starred cities are kept on this phone, per driver; starred stores are kept in the database. Never saved before sign-in.
  const STAR_PREFIX = "proTankr:deliveryCityStars:";
  const [cityStars, setCityStars] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!userId) return;
    try { setCityStars(loadCityStars(localStorage, STAR_PREFIX, userId)); } catch { setCityStars(new Set()); }
  }, [userId]);
  const cityKey = cityStarKey;
  // Cities of favorite stores (starred or delivered to) are favorite cities automatically.
  const autoCities = useMemo(() => new Set(locations.filter((l) => l.starred && l.is_active !== false && l.city && l.state)
    .map((l) => cityKey(l.state as string, l.city as string))), [locations]);
  const toggleCity = (st: string, c: string) => {
    if (!userId || autoCities.has(cityKey(st, c))) return;
    setCityStars((prev) => {
      const next = new Set(prev); const k = cityKey(st, c);
      next.has(k) ? next.delete(k) : next.add(k);
      saveCityStars(localStorage, STAR_PREFIX, userId, next);
      return next;
    });
  };
  // undefined = the list; null = a new location; a row = editing it.
  const [editing, setEditing] = useState<DeliveryLocation | null | undefined>(undefined);
  const { data: products } = useProductsCatalog();

  // Open on the selected delivery's city, else the one nearest the pickup, else the first.
  useEffect(() => {
    if (area || locations.length === 0) return;
    const key = defaultLocationCity(locations, { selectedId: selectedLocationId, origin });
    const l = key ? locations.find((x) => `${(x.city ?? "").trim().toLowerCase()}|${(x.state ?? "").trim().toUpperCase()}` === key) : null;
    setArea({ state: l ? (l.state ?? "").trim().toUpperCase() : "", county: "", city: "" });
  }, [area, locations, selectedLocationId, origin]);

  const searching = !!query.trim();
  const list = useMemo(() => {
    const base = searching ? filterLocations(locations, { origin: null, nearMe: false, query }) : inArea(locations, area ?? { state: "", county: "", city: "" });
    return [...base].sort(byNumberThenName);
  }, [locations, area, query, searching]);
  // Starred stores are always up top, in every area; the rest of the area waits behind "Show all".
  const favorites = useMemo(() => locations.filter((l) => l.starred && l.is_active !== false).sort(byNumberThenName), [locations]);
  const others = useMemo(() => list.filter((l) => !l.starred), [list]);
  const shown = searching ? list : showAll || favorites.length === 0 ? others : [];

  const cityList = useMemo(() => cityOptions(locations, area?.state ?? "", area?.county ?? ""), [locations, area?.state, area?.county]);
  const favCities = cityList.filter((c) => (cityStars.has(cityKey(area?.state ?? "", c.value)) || autoCities.has(cityKey(area?.state ?? "", c.value))));
  const restCities = cityList.filter((c) => !(cityStars.has(cityKey(area?.state ?? "", c.value)) || autoCities.has(cityKey(area?.state ?? "", c.value))));
  // A starred store whose city isn't starred still shows up top.
  const favStoresElsewhere = useMemo(() => locations.filter((l) => l.starred && l.is_active !== false
    && !cityStars.has(cityKey((l.state ?? "").trim(), (l.city ?? "").trim())) && !autoCities.has(cityKey((l.state ?? "").trim(), (l.city ?? "").trim()))).sort(byNumberThenName), [locations, cityStars, autoCities]);

  // Places within a few miles of where the driver is, nearest first: the usual answer to "where am I going".
  const nearby = useMemo(() => (searching ? [] : nearbyPlaces(locations, origin)), [locations, origin, searching]);
  // (Keep every hook above the editor's early return below: a hook after it crashes the screen when Add is tapped.)

  const pick = (l: DeliveryLocation) => onPick?.({ locationId: l.location_id, oneOffName: null, deliveryType: l.delivery_type });
  const done = () => { onChanged?.(); setEditing(undefined); };

  if (editing !== undefined && companyId && userId) {
    return (
      <>
        <button type="button" onClick={() => setEditing(undefined)} style={{ ...linkBtn, marginBottom: 12 }}>‹ Back to list</button>
        <LocationEditor
          key={editing?.location_id ?? "new"}
          companyId={companyId}
          userId={userId}
          location={editing}
          tanks={tanks}
          existing={locations}
          products={products}
          seedName={editing ? "" : query.trim()}
          onSaved={(l) => { onChanged?.(); if (!editing && onPick) pick(l); else setEditing(undefined); }}
          onUseExisting={(l) => (onPick && !editing ? pick(l) : setEditing(l))}
          onRetired={done}
        />
      </>
    );
  }

  // Cities and stores look like the terminal Select Location screen: starred first, the rest behind a toggle.
  const row = (key: string, starred: boolean, onStar: () => void, onTap: () => void, active: boolean, title: string, sub?: string, onEdit?: () => void) => (
    <div key={key} role="button" tabIndex={0} onClick={onTap}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap(); } }}
      className={["flex items-center rounded-[2px] border cursor-pointer select-none hover:bg-white/5", active ? "border-white/30 bg-white/5" : "border-white/10"].join(" ")}>
      <button type="button" aria-label={starred ? "Unstar" : "Star"} onClick={(e) => { e.stopPropagation(); onStar(); }}
        style={{ flexShrink: 0, width: 26, height: 26, marginLeft: 12, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, lineHeight: 1, cursor: "pointer", background: "transparent",
          border: `1px solid ${starred ? "rgba(234,179,8,0.55)" : "rgba(255,255,255,0.30)"}`, color: starred ? "rgba(234,179,8,0.95)" : "rgba(255,255,255,0.30)" }}>{starred ? "★" : "☆"}</button>
      <div className="min-w-0 flex-1 px-3 py-3">
        <div className="text-sm font-semibold text-white truncate">{title}</div>
        {sub ? <div className="text-xs text-white/50 truncate mt-0.5">{sub}</div> : null}
      </div>
      {onEdit && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onEdit(); }} aria-label={`Edit ${title}`}
          style={{ flexShrink: 0, padding: "0 14px", alignSelf: "stretch", background: "transparent", border: "none", borderLeft: `1px solid ${HAIR}`, color: MUTE, ...CAPS, cursor: "pointer" }}>Edit ›</button>
      )}
    </div>
  );
  const toggleBtn = (open: boolean, onClick: () => void, label: string) => (
    <button type="button" onClick={onClick}
      className="w-full flex items-center justify-between rounded-[2px] border border-white/10 px-3 py-2.5 text-xs font-semibold text-white/50 hover:bg-white/5">
      <span>{label}</span><span className="text-white/30">{open ? "▲" : "▼"}</span>
    </button>
  );
  const heading = (t: string) => <div className="mb-2 text-xs uppercase tracking-wide text-white/50">{t}</div>;
  const storeRow = (l: DeliveryLocation, withCity: boolean) =>
    row(l.location_id, l.starred, () => void onToggleStar?.(l.location_id, !l.starred), () => (onPick ? pick(l) : setEditing(l)),
      l.location_id === selectedLocationId, locationTitle(l),
      [withCity ? [l.city, l.state].filter(Boolean).join(", ") : null, kindsOf(l).some((k) => k !== "store") ? placeKindsLabel(kindsOf(l)) : null, l.address, l.delivery_type === "pump_off" ? "Pump off" : null].filter(Boolean).join(" · ") || undefined,
      () => setEditing(l));

  const newBtn = companyId && userId ? (
    <button type="button" onClick={() => setEditing(null)}
      style={{ width: "100%", marginTop: 14, padding: "14px 0", border: `1px solid ${HAIR}`, background: "#050505", color: "#fff", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>
      + New location{query.trim() ? ` “${query.trim()}”` : ""}
    </button>
  ) : null;


  const cityObj = area?.city ? { state: area.state, city: area.city } : null;
  const storesHere = cityObj ? list : [];
  const favStores = storesHere.filter((l) => l.starred);
  const otherStores = storesHere.filter((l) => !l.starred);

  return (
    <>
      <AreaChooser noCity open={areaOpen} locations={locations} value={area ?? { state: "", county: "", city: "" }}
        onPick={(p) => { setArea({ ...p, city: "" }); setLimit(PAGE); setQuery(""); setShowAll(false); setCitiesOpen(false); }} onClose={() => setAreaOpen(false)} />
      {locations.length === 0 ? (
        <div>
          <div style={{ ...PANEL, fontSize: 14, color: MUTE, padding: 14 }}>No saved locations yet. Add the store you are delivering to and it is saved for next time.</div>
          {newBtn}
        </div>
      ) : (
        <div className="space-y-4">
          {onPick && (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setFilterOpen((o) => !o)} aria-expanded={filterOpen || favorites.length === 0}
                style={{ padding: "8px 14px", border: `1px solid ${filterOpen || favorites.length === 0 ? "#fff" : HAIR}`, background: filterOpen || favorites.length === 0 ? "#fff" : "#050505", ...CAPS, color: filterOpen || favorites.length === 0 ? "#000" : "#fff", letterSpacing: "0.1em", cursor: "pointer" }}>
                Filter
              </button>
            </div>
          )}
          {onPick && !filterOpen && favorites.length > 0 ? (
            <div>
              {heading("Favorites")}
              <div className="grid grid-cols-1 gap-2">{favorites.map((l) => storeRow(l, true))}</div>
              {newBtn}
            </div>
          ) : (<>
          <input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} placeholder="Search number, name or city" style={FIELD} />

          {nearby.length > 0 && (
            <div>{heading("Nearby")}<div className="grid grid-cols-1 gap-2">{nearby.map((l) => storeRow(l, true))}</div></div>
          )}

          {searching ? (
            <div className="grid grid-cols-1 gap-2">
              {list.length === 0 && <div style={{ fontSize: 14, color: MUTE }}>No matches.</div>}
              {list.slice(0, limit).map((l) => storeRow(l, true))}
              {list.length > limit && toggleBtn(false, () => setLimit((n) => n + PAGE), `Show ${Math.min(PAGE, list.length - limit)} more`)}
            </div>
          ) : onPick && !cityObj && locations.length <= FEW_LOCATIONS ? (
            // A handful of saved stores: just list them (city on each), no city step.
            <>
              <div className="grid grid-cols-1 gap-2">{[...locations].filter((l) => l.is_active !== false).sort(byNumberThenName).map((l) => storeRow(l, true))}</div>
              {newBtn}
            </>
          ) : cityObj ? (
            <>
              <div className="text-sm text-white/70 flex items-center justify-between gap-2">
                <span>Showing stores in <span className="text-white">{cityObj.city}, {cityObj.state}</span></span>
                <button type="button" onClick={() => { setArea({ state: cityObj.state, county: area?.county ?? "", city: "" }); setShowAll(false); }}
                  className="shrink-0 text-xs font-semibold text-white/45 hover:text-white/70">Cities</button>
              </div>
              {favStores.length > 0 && <div>{heading("Favorites")}<div className="grid grid-cols-1 gap-2">{favStores.map((l) => storeRow(l, false))}</div></div>}
              {otherStores.length > 0 && favStores.length > 0 && toggleBtn(showAll, () => setShowAll((v) => !v), showAll ? "Hide all stores" : `Show all stores (${otherStores.length})`)}
              {(showAll || favStores.length === 0) && <div className="grid grid-cols-1 gap-2">{otherStores.slice(0, limit).map((l) => storeRow(l, false))}</div>}
              {newBtn}
            </>
          ) : (
            <>
              <div className="text-sm text-white/70 flex items-center justify-between gap-2">
                <span>Showing cities in <span className="text-white">{area?.county ? `${area.county}, ` : ""}{stateName(area?.state ?? "") || "all states"}</span></span>
                <button type="button" onClick={() => setAreaOpen(true)} className="shrink-0 text-xs font-semibold text-white/45 hover:text-white/70">Change</button>
              </div>
              <div>
                {heading("Favorites")}
                {favCities.length === 0 && favStoresElsewhere.length === 0 ? (
                  <div className="text-sm text-white/40">No favorites yet. Star the stores you deliver to and they stay at the top. Anywhere you deliver is added for you.</div>
                ) : (
                  <div className="grid grid-cols-1 gap-2">
                    {favCities.map((c) => row(`c-${c.value}`, true, () => toggleCity(area?.state ?? "", c.value), () => setArea({ state: area?.state ?? "", county: area?.county ?? "", city: c.value }), false, c.value, `${c.count} location${c.count === 1 ? "" : "s"}`))}
                    {favStoresElsewhere.map((l) => storeRow(l, true))}
                  </div>
                )}
              </div>
              {restCities.length > 0 && toggleBtn(citiesOpen, () => setCitiesOpen((v) => !v), citiesOpen ? "Hide all cities" : `Show all cities (${restCities.length})`)}
              {(citiesOpen || (favCities.length === 0 && favStoresElsewhere.length === 0)) && (
                <div className="grid grid-cols-1 gap-2">
                  {restCities.map((c) => row(`c-${c.value}`, false, () => toggleCity(area?.state ?? "", c.value), () => setArea({ state: area?.state ?? "", county: area?.county ?? "", city: c.value }), false, c.value, `${c.count} location${c.count === 1 ? "" : "s"}`))}
                </div>
              )}
              {newBtn}
            </>
          )}
          </>)}
        </div>
      )}
    </>
  );
}

export function LocationPicker({
  open, title, origin = null, locations, tanks = [], companyId, userId, onPick, onClose, onLocationAdded, selectedLocationId = null, onToggleStar, kinds,
}: {
  kinds?: PlaceKind[];
  open: boolean;
  title: string;
  origin?: LatLon | null;
  locations: DeliveryLocation[];
  onPick: (to: DeliveryDestination) => void;
  onClose: () => void;
  tanks?: LocationTank[];
  companyId: string | null;
  userId: string | null;
  // Called after a location is added, edited or retired, so the caller can reload its list.
  onLocationAdded?: () => void;
  selectedLocationId?: string | null;
  onToggleStar?: (locationId: string, star: boolean) => void | Promise<void>;
}) {
  return (
    <FullscreenModal open={open} title={title} onClose={onClose} footer={null}>
      {open && (
        <LocationBrowser origin={origin} locations={locations} tanks={tanks} companyId={companyId} userId={userId}
          onPick={onPick} onChanged={onLocationAdded} selectedLocationId={selectedLocationId} onToggleStar={onToggleStar} kinds={kinds} />
      )}
    </FullscreenModal>
  );
}
