// lib/trips/dr.ts
//
// The Delivery Receipt (DR): what was delivered, where, when and by whom, for ONE delivery and ONE order. Derived from the
// trip's rows like the PTD, and rendered two ways: a customer copy and an admin copy. The customer copy never carries
// anything from the load side (BOL numbers, supplier, terminal, other stops) or any internal delay reason, and it prints
// only this company's own delivery notes. The admin copy is the same document plus the BOL each line came from.
// Pure: no Supabase, no React, no clock.

import { buildDeliveryLines, type BuiltLine } from "./deliveryLines.ts";
import { loggedDelays } from "./delays.ts";
import { deliveryDetailsFor, additiveLabel, issueLabel } from "./deliveryDetails.ts";
import type { TripCompartmentLoadRow, TripDeliveryLineRow, TripDeliveryRow, TripEventRow, TripOrderRow, TripRow } from "./types.ts";

export type DrAudience = "customer" | "admin";

/** Delay reasons a customer may see: road and weather, and things at their own site. Anything else (dispatch, breakdowns, the rack) is internal. */
export const CUSTOMER_DELAY_CODES = new Set([
  "traffic", "accident", "road_closed", "weather", "train", "blocked_access",
  "tanks_not_ready", "other_delivery", "wait_delivery", "store_staff", "store_closed", "customer_wait", "store_equipment", "vapor_issue", "no_fit",
]);

export type Carrier = { name: string | null; address: string | null; phone: string | null; email: string | null; dot: string | null; mc: string | null };
export type DrInput = {
  trip: TripRow; orders: TripOrderRow[]; deliveries: TripDeliveryRow[]; compLoads: TripCompartmentLoadRow[];
  lines: TripDeliveryLineRow[]; events: TripEventRow[];
};
export type DrNames = {
  product: (id: string | null) => string; delivery: (d: TripDeliveryRow) => string; driver: (id: string | null) => string;
  /** A driver's saved signature (path), for a delivery signed before the signature was kept on the trip. */
  signature?: (id: string | null) => string | null;
};

export type DrLine = { label: string; gallons: number | null; kind: string | null; bol: string | null; supplier: string | null };
export type DrProduct = { name: string; lines: DrLine[]; total: number; api: number | null; apiNote: string | null; temp: number | null };
export type Dr = {
  audience: DrAudience;
  carrier: Carrier;
  customer: string | null;
  site: string;
  address: string | null;
  orderNumber: string | null;
  deliveryId: string;
  orderId: string | null;
  date: string | null;
  driver: string | null;
  arrivedAt: string | null; beganAt: string | null; finishedAt: string | null;
  delaysEnRoute: { label: string; minutes: number }[];
  delaysAtSite: { label: string; minutes: number }[];
  products: DrProduct[];
  bio: string[]; additives: string[]; issues: string[];
  consigneeName: string | null; consigneeSigned: boolean;
  /** Drawn signatures (SVG path data), when there are any. */
  consigneeSignature: string | null; driverSignature: string | null;
  unaccountedMin: number | null;
};

const num = (x: unknown): number | null => { if (x == null || x === "") return null; const n = Number(x); return Number.isFinite(n) ? n : null; };
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The delivering driver's drawn signature: the one kept on the trip when they signed, else their saved one (if they signed). */
function driverSig(events: DrInput["events"], d: TripDeliveryRow, names: DrNames): string | null {
  const kept = events.filter((e) => e.event_type === "signature_accepted" && e.delivery_id === d.delivery_id && (e.payload as { role?: string; signature?: string } | null)?.signature)
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
  if (kept) return (kept.payload as { signature: string }).signature;
  return d.driver_signed_at && names.signature ? names.signature(d.delivering_driver_id ?? null) : null;
}

/** The lines to use for a delivery: the recorded ones, or (a trip from before lines existed) worked out from its compartments. */
function linesFor(input: DrInput, d: TripDeliveryRow): (BuiltLine & { compartment_load_id: string | null })[] {
  const own = input.lines.filter((l) => l.delivery_id === d.delivery_id && l.status === "fueled");
  if (own.length) return own;
  const comps = input.compLoads.filter((c) => c.delivery_id === d.delivery_id && c.disposition === "delivered");
  const splits = deliveryDetailsFor(input.events, d.delivery_id)?.splits ?? [];
  return buildDeliveryLines(comps.map((c) => {
    const sp = splits.filter((x) => x.comp === c.comp_number);
    return { compartment: c, splits: sp.length > 1 ? sp.map((x) => ({ tank: x.tank, gallons: x.gallons })) : undefined };
  }));
}

export function buildDrs(input: DrInput, names: DrNames, carrier: Carrier, audience: DrAudience, only?: { deliveryId?: string }): Dr[] {
  const out: Dr[] = [];
  const delays = loggedDelays(input.events);
  const primary = input.orders.find((o) => o.is_primary) ?? input.orders[0] ?? null;
  const orderOf = (id: string | null) => input.orders.find((o) => o.order_id === id) ?? primary;
  const comps = new Map(input.compLoads.map((c) => [c.compartment_load_id, c]));
  const visible = (code: string) => audience === "admin" || CUSTOMER_DELAY_CODES.has(code);
  const label = (x: { label: string; note: string | null }) => (audience === "admin" && x.note ? `${x.label}: ${x.note}` : x.label);

  for (const d of input.deliveries.filter((x) => x.status === "complete" && (!only?.deliveryId || x.delivery_id === only.deliveryId)).sort((a, b) => a.seq - b.seq)) {
    const all = linesFor(input, d);
    const orderIds = [...new Set(all.map((l) => l.order_id ?? null))];
    for (const oid of orderIds.length ? orderIds : [null]) {
      const mine = all.filter((l) => (l.order_id ?? null) === oid);
      const byProduct = new Map<string, DrProduct & { _apiVol: number; _apiSum: number; _tVol: number; _tSum: number; _rows: number }>();
      for (const l of mine) {
        const key = l.product_id ?? "?";
        const p = byProduct.get(key) ?? { name: names.product(l.product_id), lines: [], total: 0, api: null, apiNote: null, temp: null, _apiVol: 0, _apiSum: 0, _tVol: 0, _tSum: 0, _rows: 0 };
        const g = num(l.gallons) ?? 0;
        const src = l.compartment_load_id ? comps.get(l.compartment_load_id) : null;
        p.lines.push({ label: [l.label || l.tank_number || "Unit", l.kind && l.kind !== "tank" ? `(${l.kind})` : null].filter(Boolean).join(" "), gallons: num(l.gallons), kind: l.kind ?? null, bol: audience === "admin" ? src?.bol_number ?? null : null, supplier: audience === "admin" ? src?.supplier ?? null : null });
        p.total += g;
        const api = num(src?.api), t = num(src?.temp_f);
        if (api != null && g > 0) { p._apiVol += g; p._apiSum += api * g; p._rows++; }
        if (t != null && g > 0) { p._tVol += g; p._tSum += t * g; }
        byProduct.set(key, p);
      }
      const products: DrProduct[] = [...byProduct.values()].map((p) => ({
        name: p.name, lines: p.lines, total: Math.round(p.total * 10) / 10,
        api: p._apiVol > 0 ? round1(p._apiSum / p._apiVol) : null,
        apiNote: p._apiVol > 0 ? (p._rows > 1 ? "blended estimate" : "from the load") : null,
        temp: p._tVol > 0 ? Math.round(p._tSum / p._tVol) : null,
      }));
      const det = deliveryDetailsFor(input.events, d.delivery_id);
      const bio = input.compLoads.filter((c) => c.delivery_id === d.delivery_id && (c.bio_blend || Number(c.bio_gallons) > 0) && (oid == null || (c.order_id ?? null) === oid || (c.order_id == null && oid === (primary?.order_id ?? null))))
        .sort((a, b) => a.comp_number - b.comp_number).map((c) => (Number(c.bio_gallons) > 0 ? `${Math.round(Number(c.bio_gallons)).toLocaleString("en-US")} gal bio` : String(c.bio_blend)));
      const mineDelays = delays.filter((x) => x.deliveryId === d.delivery_id && visible(x.code));
      const order = orderOf(oid);
      out.push({
        audience, carrier,
        customer: order?.customer ?? input.trip.customer ?? null,
        site: names.delivery(d), address: d.one_off_address ?? null,
        orderNumber: order?.order_number ?? null, deliveryId: d.delivery_id, orderId: oid,
        date: d.left_at ?? d.begin_at ?? d.arrived_at ?? null,
        driver: d.delivering_driver_id ? names.driver(d.delivering_driver_id) : null,
        arrivedAt: d.arrived_at, beganAt: d.begin_at, finishedAt: d.left_at,
        delaysEnRoute: mineDelays.filter((x) => x.leg === "to_drop").map((x) => ({ label: label(x), minutes: x.minutes })),
        delaysAtSite: mineDelays.filter((x) => x.leg === "at_drop").map((x) => ({ label: label(x), minutes: x.minutes })),
        products, bio,
        additives: det ? [...det.additives.map(additiveLabel), ...(det.additiveNote ? [det.additiveNote] : [])] : [],
        issues: det ? [...det.issues.map(issueLabel), ...(det.issueNote ? [det.issueNote] : [])] : [],
        consigneeName: d.consignee_name ?? null, consigneeSigned: !!d.consignee_signature,
        consigneeSignature: d.consignee_signature ?? null,
        driverSignature: driverSig(input.events, d, names),
        unaccountedMin: audience === "admin" ? num(d.unaccounted_delay_min) : null,
      });
    }
  }
  return out;
}

// ── HTML (email and preview): inline styles only, so it renders the same in a mail client ─────────────────────
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const fmt = (iso: string | null, tz?: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "numeric", day: "numeric", year: "2-digit", hour: "numeric", minute: "2-digit", ...(tz ? { timeZone: tz } : {}) }) : "");
const gal = (n: number | null) => (n == null ? "" : `${n.toLocaleString("en-US", { maximumFractionDigits: 1 })} gal`);

/** An <img> source for a signature path: an SVG data URI (shows in the app; an email passes its own PNG instead). */
export const sigSrc = (path: string | null): string | null =>
  path ? `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><path d="${path.replace(/"/g, "")}" fill="none" stroke="#111" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`)}` : null;
const sigBlock = (label: string, src: string | null | undefined) => src
  ? `<div style="margin-top:12px"><div style="color:#666;font-size:11px">${label}</div><img alt="" src="${src}" width="180" height="60" style="display:block;border-bottom:1px solid #999;background:#fff"></div>` : "";

export function drHtml(dr: Dr, tz?: string, sig: { consignee?: string | null; driver?: string | null } = {}): string {
  const row = (a: string, b: string) => (b ? `<tr><td style="color:#666;padding:2px 12px 2px 0;vertical-align:top">${esc(a)}</td><td style="padding:2px 0">${b}</td></tr>` : "");
  const c = dr.carrier;
  const delay = (x: { label: string; minutes: number }) => `${esc(x.label)}${x.minutes ? ` (${x.minutes} min)` : ""}`;
  const products = dr.products.map((p) => `
    <div style="margin:10px 0 0"><b>${esc(p.name)}</b> <span style="color:#444">${esc(gal(p.total))}</span>
      ${p.api != null ? `<div style="color:#666;font-size:12px">API ${p.api}${p.apiNote ? ` (${esc(p.apiNote)})` : ""}${p.temp != null ? ` · ${p.temp}°F` : ""}</div>` : p.temp != null ? `<div style="color:#666;font-size:12px">${p.temp}°F</div>` : ""}
      <ul style="margin:4px 0 0 18px;padding:0">${p.lines.map((l) => `<li>${esc(l.label)}: ${esc(gal(l.gallons))}${l.bol ? ` <span style="color:#666">· BOL ${esc(l.bol)}${l.supplier ? ` · ${esc(l.supplier)}` : ""}</span>` : ""}</li>`).join("")}</ul></div>`).join("");
  return `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#111;font-size:14px;line-height:1.45">
    <div style="font-size:18px;font-weight:800">Delivery Receipt${dr.audience === "admin" ? " <span style=\"font-size:11px;color:#a00\">(admin copy)</span>" : ""}</div>
    ${c.name ? `<div style="color:#444;margin:2px 0 10px">${esc(c.name)}${c.address ? ` · ${esc(c.address)}` : ""}${c.phone ? ` · ${esc(c.phone)}` : ""}${c.email ? ` · ${esc(c.email)}` : ""}${c.dot ? ` · DOT ${esc(c.dot)}` : ""}${c.mc ? ` · MC ${esc(c.mc)}` : ""}</div>` : ""}
    <table style="border-collapse:collapse">
      ${row("Customer", esc(dr.customer))}${row("Delivered to", esc(dr.site) + (dr.address ? `<br><span style="color:#666">${esc(dr.address)}</span>` : ""))}${row("Order", esc(dr.orderNumber))}
      ${row("Date", esc(fmt(dr.date, tz)))}${row("Driver", esc(dr.driver))}${row("Arrived", esc(fmt(dr.arrivedAt, tz)))}${row("Began", esc(fmt(dr.beganAt, tz)))}${row("Finished", esc(fmt(dr.finishedAt, tz)))}
    </table>
    ${dr.delaysEnRoute.length ? `<div style="margin-top:10px"><b>Delays on the way</b>: ${dr.delaysEnRoute.map(delay).join("; ")}</div>` : ""}
    ${dr.delaysAtSite.length ? `<div style="margin-top:6px"><b>Delays after arrival</b>: ${dr.delaysAtSite.map(delay).join("; ")}</div>` : ""}
    ${products}
    <div style="color:#666;font-size:11px;margin-top:6px">Gallons are gross gallons (meter), not temperature corrected.</div>
    ${dr.bio.length ? `<div style="margin-top:8px"><b>Blended</b>: ${dr.bio.map(esc).join(", ")}</div>` : ""}
    ${dr.additives.length ? `<div style="margin-top:6px"><b>Additives</b>: ${dr.additives.map(esc).join(", ")}</div>` : ""}
    ${dr.issues.length ? `<div style="margin-top:6px"><b>Notes</b>: ${dr.issues.map(esc).join("; ")}</div>` : ""}
    ${dr.unaccountedMin ? `<div style="margin-top:6px;color:#a00">Unaccounted time: ${dr.unaccountedMin} min</div>` : ""}
    ${dr.consigneeName ? `<div style="margin-top:10px"><b>Received by</b>: ${esc(dr.consigneeName)}${dr.consigneeSigned ? " (signed)" : ""}</div>` : ""}
    ${sigBlock("Consignee signature", sig.consignee ?? sigSrc(dr.consigneeSignature))}
    ${sigBlock(`Driver signature${dr.driver ? `: ${esc(dr.driver)}` : ""}`, sig.driver ?? sigSrc(dr.driverSignature))}
  </div>`;
}
