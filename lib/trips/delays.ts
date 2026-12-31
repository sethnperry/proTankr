// lib/trips/delays.ts
//
// The Delay button on the Driver Dashboard. A driver taps it when something is
// holding the truck up, picks a reason (the list depends on which leg of the
// trip they are on), and the clock runs until they tap it again or tap Arrive.
// Each delay is saved as one "delay_logged" trip event, so the delivery screen
// can subtract it before asking about leftover time.
//
// The running delay lives on the phone (it has no end yet); only a finished
// one is written to the trip.

import { terminalIssueLabel } from "./terminalIssues.ts";
import { newId } from "./tripStore.ts";
import type { TripEventRow } from "./types.ts";

export type DelayLeg = "pre_trip" | "to_rack" | "at_rack" | "to_drop" | "at_drop";

export const DELAY_EVENT = "delay_logged";
/** Saved the moment a delay begins, so the PTD and dispatch see it while it runs. The "delay_logged" at its end closes it. */
export const DELAY_START_EVENT = "delay_started";

export const LEG_LABEL: Record<DelayLeg, string> = {
  pre_trip: "Before the trip",
  to_rack: "Driving to the rack",
  at_rack: "At the rack",
  to_drop: "Driving to the drop",
  at_drop: "At the drop",
};

export type DelayReasonOption = { code: string; label: string };

const BLOCKED: DelayReasonOption = { code: "blocked_access", label: "Blocked access to the delivery area" };
export const SHOP_CODE = "shop";
const SHOP: DelayReasonOption = { code: SHOP_CODE, label: "At the shop (service)" };
const DOWN_DAY: DelayReasonOption = { code: "down_day", label: "Down Day (waiting on price change)" };
const ROAD: DelayReasonOption[] = [
  { code: "traffic", label: "Traffic" },
  { code: "accident", label: "Accident ahead" },
  { code: "road_closed", label: "Road closed / detour" },
  { code: "weather", label: "Weather" },
  { code: "breakdown", label: "Truck Down" },
  { code: "dispatch_wait", label: "Waiting on dispatch" },
  { code: "train", label: "Train / bridge" },
  SHOP,
  DOWN_DAY,
];

export const DELAY_REASONS: Record<DelayLeg, DelayReasonOption[]> = {
  pre_trip: [
    { code: "dispatch_wait", label: "Waiting on dispatch" },
    { code: "order_problem", label: "Waiting on an order or paperwork" },
    { code: "breakdown", label: "Truck Down" },
    { code: "equipment_wait", label: "Waiting on equipment" },
    SHOP,
    DOWN_DAY,
  ],
  to_rack: [...ROAD],
  at_rack: [
    { code: "long_line", label: "Long line" },
    { code: "rack_down", label: "Rack down" },
    { code: "arm_down", label: "Arm down" }, // asks the lane (and the product on a split load) before the timer starts
    { code: "terminal_issue", label: "Terminal issue" },
    { code: "gauging", label: "Gauging / terminal closed" },
    SHOP,
    { code: "order_problem", label: "Order or paperwork problem" },
    { code: "breakdown", label: "Truck Down" },
    DOWN_DAY,
  ],
  to_drop: [...ROAD, BLOCKED],
  at_drop: [
    BLOCKED,
    { code: "tanks_not_ready", label: "Load won't fit / tanks full" },
    { code: "other_delivery", label: "Another truck delivering" },
    { code: "wait_delivery", label: "Waiting on another delivery" },
    { code: "store_staff", label: "Waiting on the store (manager, key or gate)" },
    { code: "no_fit", label: "No Fit" },
    { code: "store_closed", label: "Store closed / no one to receive" },
    { code: "customer_wait", label: "Customer asked me to wait" },
    { code: "store_equipment", label: "Equipment problem at the store" },
    { code: "vapor_issue", label: "Vapor recovery or hose problem" },
    { code: "breakdown", label: "Truck Down" },
    DOWN_DAY,
  ],
};

/** A company-written delay reason. The label rides in the code, so history reads right wherever it is shown. */
export const CUSTOM_PREFIX = "x:";
export const customCode = (label: string): string => `${CUSTOM_PREFIX}${label.trim().slice(0, 60)}`;
export const isCustomCode = (code: string | null | undefined): boolean => !!code && code.startsWith(CUSTOM_PREFIX);

/** What a company saves when it edits a leg's list: every reason in order, built-ins renamed or hidden, its own added. */
export type LegReasonEdit = { code: string; label: string; hidden?: boolean };
export type LegOverrides = Partial<Record<DelayLeg, LegReasonEdit[]>>;

/** The reasons the driver sees on this leg: the company's edited list if it has one, else the standard list. */
export function reasonsForLeg(leg: DelayLeg, overrides?: LegOverrides | null): DelayReasonOption[] {
  const mine = overrides?.[leg];
  if (!mine || !mine.length) return DELAY_REASONS[leg];
  return mine.filter((r) => !r.hidden && r.label.trim()).map((r) => ({ code: r.code, label: r.label.trim() }));
}

/** The standard list for a leg as an editable list. */
export const standardLegEdit = (leg: DelayLeg): LegReasonEdit[] => DELAY_REASONS[leg].map((r) => ({ code: r.code, label: r.label }));

export const OTHER_CODE = "other";

/** Reasons a drop was held up, offered when the company hasn't written its own. Saved as the delay note (no id needed). */
export const DROP_DELAY_BUILTINS: string[] = [
  "No Fit",
  "Blocked access to the delivery area",
  "Store closed / no one to receive",
  "Tanks full or not ready",
  "Customer asked me to wait",
  "Waiting on another delivery",
  "Waiting on the store (manager, key or gate)",
  "Waiting on the store to clear the fill",
  "Fill hard to find or reach",
  "Equipment problem at the store",
  "Vapor recovery or hose problem",
  "Waiting on dispatch for instructions",
  "Unsafe conditions on site",
  "Truck problem",
];

/** Reasons that are a moment, not a wait: they are stamped on the timeline with no timer (Truck Down). */
export const INSTANT_CODES = new Set(["breakdown"]);

export function delayReasonLabel(code: string | null | undefined, note?: string | null): string {
  if (!code) return note?.trim() || "Delay";
  if (code === OTHER_CODE) return note?.trim() || "Other";
  if (isCustomCode(code)) return code.slice(CUSTOM_PREFIX.length);
  const fromTerminal = terminalIssueLabel(code);
  if (fromTerminal) return fromTerminal;
  for (const leg of Object.keys(DELAY_REASONS) as DelayLeg[]) {
    const hit = DELAY_REASONS[leg].find((r) => r.code === code);
    if (hit) return hit.label;
  }
  return code;
}

// Which leg the driver is on, from the next trip step. Null when no delay
// makes sense there (no trip, between stops, loaded and waiting to pick a drop).
export function legForStep(kind: string): DelayLeg | null {
  switch (kind) {
    case "arrive_pickup": return "to_rack";
    case "planner":
    case "loaded": return "at_rack";
    case "arrive_delivery": return "to_drop";
    case "finish_delivery": return "at_drop";
    default: return null;
  }
}

export type RunningDelay = {
  tripId: string;
  leg: DelayLeg;
  code: string;
  note: string | null;
  startedAt: string;
  // The pickup or delivery the delay belongs to.
  pickupId: string | null;
  deliveryId: string | null;
  /** The "delay_started" event saved when it began, so its end can close it. */
  startEventId?: string;
};

const key = (userId: string) => `proTankr:u:${userId}:delay`;

export function readRunningDelay(userId: string): RunningDelay | null {
  try {
    const raw = localStorage.getItem(key(userId));
    return raw ? (JSON.parse(raw) as RunningDelay) : null;
  } catch {
    return null;
  }
}
export function writeRunningDelay(userId: string, d: RunningDelay | null) {
  try {
    if (d) localStorage.setItem(key(userId), JSON.stringify(d));
    else localStorage.removeItem(key(userId));
  } catch {
    /* private mode: the delay just won't survive a reload */
  }
}

export type LoggedDelay = {
  leg: DelayLeg;
  code: string;
  label: string;
  note: string | null;
  minutes: number;
  startedAt: string;
  endedAt: string;
  pickupId: string | null;
  deliveryId: string | null;
  /** Still running: minutes are so far, and it has no end yet. */
  ongoing?: boolean;
};

/** A delay still running, in the shape of a logged one (minutes so far), so a document can show it as it happens. */
export function ongoingAsLogged(d: RunningDelay, nowMs: number): LoggedDelay {
  const started = Date.parse(d.startedAt);
  return {
    leg: d.leg, code: d.code, label: delayReasonLabel(d.code, d.note), note: d.note,
    minutes: Number.isFinite(started) ? Math.max(0, Math.floor((nowMs - started) / 60000)) : 0,
    startedAt: d.startedAt, endedAt: new Date(nowMs).toISOString(), pickupId: d.pickupId, deliveryId: d.deliveryId, ongoing: true,
  };
}

export function delayEventPayload(d: RunningDelay, endedAtIso: string) {
  const minutes = Math.max(0, Math.round((Date.parse(endedAtIso) - Date.parse(d.startedAt)) / 60000));
  return {
    leg: d.leg,
    code: d.code,
    label: delayReasonLabel(d.code, d.note),
    note: d.note,
    minutes,
    started_at: d.startedAt,
    ended_at: endedAtIso,
    ...(d.startEventId ? { start_event_id: d.startEventId } : {}),
  };
}

type EventStore = { put: (table: "trip_events", row: TripEventRow) => unknown };

/** A delay begins on a trip: save it right away. Returns the delay carrying its start event's id. */
export function recordDelayStart(store: EventStore, userId: string, d: RunningDelay): RunningDelay {
  if (!d.tripId) return d;
  const startEventId = newId();
  store.put("trip_events", {
    event_id: startEventId, trip_id: d.tripId, event_type: DELAY_START_EVENT, occurred_at: d.startedAt, actor_id: userId,
    pickup_id: d.pickupId, delivery_id: d.deliveryId,
    payload: { leg: d.leg, code: d.code, label: delayReasonLabel(d.code, d.note), note: d.note, started_at: d.startedAt },
  });
  return { ...d, startEventId };
}

const ONGOING_MAX_MS = 12 * 3600_000;

/**
 * Delays that have started and not ended: a "delay_started" with no "delay_logged" closing it. Only on a trip still running, and
 * only for 12 hours, so one whose end was never saved (the app was cleared) doesn't run forever.
 */
export function ongoingDelays(events: TripEventRow[], tripStatus: string, nowMs: number): LoggedDelay[] {
  if (tripStatus === "complete" || tripStatus === "cancelled") return [];
  const closedIds = new Set<string>();
  const closedKeys = new Set<string>();
  for (const e of events) {
    if (e.event_type !== DELAY_EVENT) continue;
    const p = (e.payload ?? {}) as Record<string, unknown>;
    if (typeof p.start_event_id === "string") closedIds.add(p.start_event_id);
    closedKeys.add(`${String(p.started_at ?? "")}|${String(p.code ?? "")}`);
  }
  const out: LoggedDelay[] = [];
  for (const e of events) {
    if (e.event_type !== DELAY_START_EVENT || closedIds.has(e.event_id)) continue;
    const p = (e.payload ?? {}) as Record<string, unknown>;
    const startedAt = String(p.started_at ?? e.occurred_at);
    if (closedKeys.has(`${startedAt}|${String(p.code ?? "")}`)) continue;
    const t = Date.parse(startedAt);
    if (!Number.isFinite(t) || nowMs - t > ONGOING_MAX_MS) continue;
    out.push({
      leg: String(p.leg) as DelayLeg, code: String(p.code ?? ""),
      label: typeof p.label === "string" && p.label ? p.label : delayReasonLabel(String(p.code ?? ""), null),
      note: typeof p.note === "string" && p.note ? p.note : null,
      minutes: Math.max(0, Math.floor((nowMs - t) / 60000)), startedAt, endedAt: new Date(nowMs).toISOString(),
      pickupId: e.pickup_id ?? null, deliveryId: e.delivery_id ?? null, ongoing: true,
    });
  }
  return out;
}

export function loggedDelays(events: TripEventRow[]): LoggedDelay[] {
  return events
    .filter((e) => e.event_type === DELAY_EVENT)
    .map((e) => {
      const p = (e.payload ?? {}) as Record<string, unknown>;
      const minutes = Number(p.minutes);
      return {
        leg: String(p.leg) as DelayLeg,
        code: String(p.code ?? ""),
        label: typeof p.label === "string" && p.label ? p.label : delayReasonLabel(String(p.code ?? ""), null),
        note: typeof p.note === "string" && p.note ? p.note : null,
        minutes: Number.isFinite(minutes) ? minutes : 0,
        startedAt: String(p.started_at ?? e.occurred_at),
        endedAt: String(p.ended_at ?? e.occurred_at),
        pickupId: e.pickup_id ?? null,
        deliveryId: e.delivery_id ?? null,
      };
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

// Minutes already explained at one delivery's drop.
export function dropDelayMinutes(delays: LoggedDelay[], deliveryId: string): number {
  return delays.filter((d) => d.deliveryId === deliveryId && d.leg === "at_drop").reduce((t, d) => t + d.minutes, 0);
}

/** The terminal warning (if any) a rack delay reason should also post for other drivers. */
export function delayIssueCode(code: string | null | undefined): "long_line" | "terminal_issue" | "rack_down" | null {
  if (code === "long_line") return "long_line";
  if (code === "rack_down") return "rack_down";
  if (code === "terminal_issue") return "terminal_issue";
  return null;
}

/**
 * Ends the running delay: logs it to its trip as a "delay_logged" event, clears it from the phone and tells any open
 * screen (the dashboard's Delay button, Plan Review's Rack Delay button) to look again. False when none was running.
 */
export function endRunningDelay(store: { put: (table: "trip_events", row: TripEventRow) => unknown }, userId: string, atIso?: string): boolean {
  const d = readRunningDelay(userId);
  if (!d) return false;
  const at = atIso ?? new Date().toISOString();
  if (!d.tripId) {
    // No trip yet: keep it on the phone; the next trip picks it up and it lands on that trip's timeline.
    writePendingDelays(userId, [...readPendingDelays(userId), { d, at }]);
    writeRunningDelay(userId, null);
    try { window.dispatchEvent(new Event("protankr:delay")); } catch { /* not a browser */ }
    return true;
  }
  store.put("trip_events", {
    event_id: newId(), trip_id: d.tripId, event_type: DELAY_EVENT, occurred_at: at, actor_id: userId,
    pickup_id: d.pickupId, delivery_id: d.deliveryId, payload: delayEventPayload(d, at),
  });
  writeRunningDelay(userId, null);
  try { window.dispatchEvent(new Event("protankr:delay")); } catch { /* not a browser */ }
  return true;
}


// ── Delays before there is a trip (waiting on dispatch) ──────────────────────

type PendingDelay = { d: RunningDelay; at: string };
const pendingKey = (userId: string) => `proTankr:u:${userId}:pendingDelays`;

export function readPendingDelays(userId: string): PendingDelay[] {
  try {
    const raw = JSON.parse(localStorage.getItem(pendingKey(userId)) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x) => x?.d && typeof x.at === "string") : [];
  } catch { return []; }
}
function writePendingDelays(userId: string, list: PendingDelay[]) {
  try {
    if (list.length) localStorage.setItem(pendingKey(userId), JSON.stringify(list));
    else localStorage.removeItem(pendingKey(userId));
  } catch { /* private mode */ }
}

/** A trip has started: any delay from before it (finished, or still running) goes onto it. Returns how many. */
export function attachPendingDelays(store: { put: (table: "trip_events", row: TripEventRow) => unknown }, userId: string, tripId: string): number {
  const running = readRunningDelay(userId);
  if (running && !running.tripId) endRunningDelay(store, userId);
  const list = readPendingDelays(userId);
  for (const { d, at } of list) {
    store.put("trip_events", {
      event_id: newId(), trip_id: tripId, event_type: DELAY_EVENT, occurred_at: at, actor_id: userId,
      pickup_id: null, delivery_id: null, payload: delayEventPayload({ ...d, tripId }, at),
    });
  }
  writePendingDelays(userId, []);
  return list.length;
}

/** Stamps a moment on the timeline with no timer: on the trip when there is one, else kept for the next trip. */
export function logInstantDelay(store: { put: (table: "trip_events", row: TripEventRow) => unknown }, userId: string, d: RunningDelay) {
  const at = d.startedAt;
  if (!d.tripId) { writePendingDelays(userId, [...readPendingDelays(userId), { d, at }]); return; }
  store.put("trip_events", {
    event_id: newId(), trip_id: d.tripId, event_type: DELAY_EVENT, occurred_at: at, actor_id: userId,
    pickup_id: d.pickupId, delivery_id: d.deliveryId, payload: delayEventPayload(d, at),
  });
}
