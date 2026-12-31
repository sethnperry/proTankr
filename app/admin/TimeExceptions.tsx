"use client";
// app/admin/TimeExceptions.tsx
//
// "+ Exception" under Loading time and Delivery time in Trip Settings: a longer limit for a product, a pump
// off, an above-ground tank, or one site. The list is collapsed by default. When several apply to a stop (or a
// split load) the longest wins. Each line shows the average time drivers actually took, as a reference.

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { FullscreenModal } from "@/lib/ui/FullscreenModal";
import { useProductsCatalog } from "@/lib/queries/useProductsCatalog";
import { useTerminalsCatalog } from "@/lib/queries/useTerminalsCatalog";
import { useDeliveryLocationList } from "@/lib/trips/useTripData";
import { locationTitle, locationPlace } from "@/lib/trips/deliveryLocations";
import { LocationPicker } from "@/app/planner/components/trip/LocationPicker";
import type { TimeException, ExceptionKind } from "@/lib/trips/timeLimits";
import type { TimeAverages } from "@/lib/trips/timeAverages";

const muted = "rgba(255,255,255,0.5)";
const field: React.CSSProperties = { padding: "8px 10px", borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.06)", color: "#fff", fontSize: 16 };
const link: React.CSSProperties = { border: "none", background: "transparent", color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0 };
const choiceBtn: React.CSSProperties = { display: "block", width: "100%", textAlign: "left", padding: "14px 12px", marginBottom: 8, borderRadius: 2, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.04)", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" };
const whiteBtn: React.CSSProperties = { padding: "12px 16px", borderRadius: 2, border: "none", background: "#fff", color: "#000", fontWeight: 800, fontSize: 14, cursor: "pointer", width: "100%" };

type Pick = { kind: ExceptionKind; product_id?: string; delivery_type?: "drop" | "pump_off"; ground_type?: "agt" | "bgt"; terminal_id?: string; location_id?: string; label: string };

export function TimeExceptions({ companyId, applies, isAdmin, baseMinutes, averages }: {
  companyId: string; applies: "loading" | "delivery"; isAdmin: boolean; baseMinutes: number; averages: TimeAverages | null;
}) {
  const [list, setList] = useState<TimeException[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [step, setStep] = useState<"type" | "product" | "terminal" | "location" | "pump" | "ground" | "minutes" | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [minutes, setMinutes] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const products = useProductsCatalog().data;
  const terminals = useTerminalsCatalog().data;
  const locs = useDeliveryLocationList(companyId, userId);

  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null)); }, []);
  const load = async () => {
    const r = await supabase.from("trip_time_exceptions").select("*").eq("company_id", companyId).eq("applies_to", applies).order("created_at");
    if (!r.error) setList((r.data ?? []) as TimeException[]);
  };
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, applies]);

  const labelOf = (e: TimeException): string => {
    if (e.kind === "product") { const p = products.find((x) => x.product_id === e.product_id); return `Product · ${p?.display_name ?? p?.product_name ?? "Product"}`; }
    if (e.kind === "pump_drop") return e.delivery_type === "pump_off" ? "Pump off" : "Drop";
    if (e.kind === "ground") return e.ground_type === "agt" ? "Above ground tank (AGT)" : "Below ground tank (BGT)";
    if (applies === "loading") return `Terminal · ${terminals.find((t) => t.terminal_id === e.terminal_id)?.terminal_name ?? "Terminal"}`;
    const l = locs.locations.find((x) => x.location_id === e.location_id);
    return `Site · ${l ? locationTitle(l) : "Store"}`;
  };

  const close = () => { setStep(null); setPick(null); setQ(""); setMinutes(""); setErr(null); };
  const choose = (p: Pick) => { setPick(p); setMinutes(String(Math.max(baseMinutes, 1))); setStep("minutes"); };
  const save = async () => {
    if (!pick) return;
    const n = Math.round(Number(minutes));
    if (!(n >= 1 && n <= 1440)) return setErr("Enter the minutes allowed, up to 1440.");
    const { label: _l, ...cols } = pick;
    const { error } = await supabase.from("trip_time_exceptions").insert({ company_id: companyId, applies_to: applies, limit_minutes: n, ...cols });
    if (error) return setErr(error.message);
    close(); setExpanded(true); await load();
  };
  const setLimit = async (e: TimeException, v: string) => {
    const n = Math.round(Number(v));
    if (!(n >= 1 && n <= 1440) || n === e.limit_minutes) return;
    await supabase.from("trip_time_exceptions").update({ limit_minutes: n, updated_at: new Date().toISOString() }).eq("exception_id", e.exception_id);
    await load();
  };
  const remove = async (e: TimeException) => { await supabase.from("trip_time_exceptions").delete().eq("exception_id", e.exception_id); await load(); };

  const needle = q.trim().toLowerCase();
  const productRows = useMemo(() => products.filter((p) => p.active && (!needle || `${p.product_name} ${p.display_name ?? ""} ${p.button_code ?? ""}`.toLowerCase().includes(needle))).slice(0, 80), [products, needle]);
  const terminalRows = useMemo(() => terminals.filter((t) => t.active !== false && (!needle || `${t.terminal_name} ${t.city ?? ""}`.toLowerCase().includes(needle))).slice(0, 80), [terminals, needle]);

  const types: { id: "product" | "pump" | "ground" | "site"; label: string; sub: string; only?: "delivery" }[] = [
    { id: "product", label: "Product", sub: "A product that takes longer, like DEF" },
    { id: "pump", label: "Pump / Drop", sub: "Pump offs take longer than a drop", only: "delivery" },
    { id: "ground", label: "AGT / BGT", sub: "Any drop into an above ground tank", only: "delivery" },
    { id: "site", label: "Site specific", sub: applies === "loading" ? "One terminal" : "One store" },
  ];

  return (
    <div style={{ margin: "-4px 0 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <button type="button" onClick={() => setExpanded((v) => !v)} disabled={!list.length} style={{ ...link, opacity: list.length ? 1 : 0.5 }}>
          {list.length ? `${list.length} exception${list.length === 1 ? "" : "s"} ${expanded ? "▴" : "▾"}` : "No exceptions"}
        </button>
        {isAdmin && <button type="button" onClick={() => setStep("type")} style={{ ...link, color: "#fff", fontWeight: 800 }}>+ Exception</button>}
      </div>
      {expanded && list.map((e) => {
        const avg = (applies === "loading" ? averages?.loading(e) : averages?.delivery(e)) ?? null;
        return (
          <div key={e.exception_id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{labelOf(e)}</div>
              {avg != null && <div style={{ fontSize: 11, color: muted }}>avg {avg} min</div>}
            </div>
            <input type="number" inputMode="numeric" defaultValue={e.limit_minutes} disabled={!isAdmin} onBlur={(ev) => void setLimit(e, ev.target.value)}
              style={{ ...field, width: 70, textAlign: "right", opacity: isAdmin ? 1 : 0.5 }} />
            <span style={{ fontSize: 13, color: muted }}>min</span>
            {isAdmin && <button type="button" aria-label="Remove exception" onClick={() => void remove(e)} style={{ ...link, fontSize: 18, color: muted }}>×</button>}
          </div>
        );
      })}

      <FullscreenModal open={step === "type"} title="Add exception" onClose={close} footer={null}>
        <div style={{ fontSize: 13, color: muted, marginBottom: 12 }}>A longer limit for part of the work. When more than one applies, or a load is split, the longest one is used.</div>
        {types.filter((t) => !t.only || t.only === applies).map((t) => (
          <button key={t.id} type="button" style={choiceBtn} onClick={() => { setQ(""); setStep(t.id === "pump" ? "pump" : t.id === "site" ? (applies === "loading" ? "terminal" : "location") : t.id); }}>
            {t.label}<div style={{ fontSize: 12, fontWeight: 500, color: muted, marginTop: 2 }}>{t.sub}</div>
          </button>
        ))}
      </FullscreenModal>

      <FullscreenModal open={step === "product"} title="Pick a product" onClose={close} footer={null}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" style={{ ...field, width: "100%", boxSizing: "border-box", marginBottom: 10 }} />
        {productRows.map((p) => (
          <button key={p.product_id} type="button" style={choiceBtn} onClick={() => choose({ kind: "product", product_id: p.product_id, label: p.display_name ?? p.product_name })}>{p.display_name ?? p.product_name}</button>
        ))}
      </FullscreenModal>

      <FullscreenModal open={step === "terminal"} title="Pick a terminal" onClose={close} footer={null}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search terminals or cities" style={{ ...field, width: "100%", boxSizing: "border-box", marginBottom: 10 }} />
        {terminalRows.map((t) => (
          <button key={t.terminal_id} type="button" style={choiceBtn} onClick={() => choose({ kind: "site", terminal_id: t.terminal_id, label: t.terminal_name ?? "Terminal" })}>
            {t.terminal_name}<div style={{ fontSize: 12, fontWeight: 500, color: muted }}>{[t.city, t.state].filter(Boolean).join(", ")}</div>
          </button>
        ))}
      </FullscreenModal>

      <LocationPicker open={step === "location"} title="Pick a store" locations={locs.locations} tanks={locs.tanks} companyId={companyId} userId={userId}
        onClose={close} onPick={(to) => { const l = locs.locations.find((x) => x.location_id === to.locationId); if (l) choose({ kind: "site", location_id: l.location_id, label: `${locationTitle(l)} · ${locationPlace(l)}` }); }} />

      <FullscreenModal open={step === "pump"} title="Pump or drop" onClose={close} footer={null}>
        <button type="button" style={choiceBtn} onClick={() => choose({ kind: "pump_drop", delivery_type: "pump_off", label: "Pump off" })}>Pump off</button>
        <button type="button" style={choiceBtn} onClick={() => choose({ kind: "pump_drop", delivery_type: "drop", label: "Drop" })}>Drop</button>
      </FullscreenModal>

      <FullscreenModal open={step === "ground"} title="Above or below ground" onClose={close} footer={null}>
        <button type="button" style={choiceBtn} onClick={() => choose({ kind: "ground", ground_type: "agt", label: "AGT" })}>AGT · above ground<div style={{ fontSize: 12, fontWeight: 500, color: muted }}>Any delivery into an above ground tank</div></button>
        <button type="button" style={choiceBtn} onClick={() => choose({ kind: "ground", ground_type: "bgt", label: "BGT" })}>BGT · below ground</button>
      </FullscreenModal>

      <FullscreenModal open={step === "minutes"} title={pick?.label ?? "Limit"} onClose={close} footer={null}>
        <div style={{ fontSize: 13, color: muted, marginBottom: 10 }}>
          Total time on site, Arrive to Finish, before the driver is asked for a reason. The company-wide {applies === "loading" ? "Loading" : "Delivery"} time is {baseMinutes} min.
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <input type="number" inputMode="numeric" autoFocus value={minutes} onChange={(e) => setMinutes(e.target.value)} style={{ ...field, width: 110, textAlign: "right", fontSize: 22 }} />
          <span style={{ fontSize: 14, color: muted }}>min</span>
        </div>
        {err && <div style={{ color: "#f87171", fontSize: 13, marginBottom: 8 }}>{err}</div>}
        <button type="button" onClick={() => void save()} style={whiteBtn}>Save exception</button>
      </FullscreenModal>
    </div>
  );
}
