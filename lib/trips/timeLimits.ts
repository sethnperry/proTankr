// lib/trips/timeLimits.ts
//
// The time a stop may take before the driver is asked why. The company has one number for loading and one for
// delivery; an exception raises it for a particular product, a pump off, an above-ground tank, or one site. When
// several apply (a split load with two products, a drop into a below-ground and an above-ground tank) the
// longest limit wins. An exception never lowers the company number. Pure.

export type ExceptionKind = "product" | "pump_drop" | "ground" | "site";

export type TimeException = {
  exception_id: string;
  company_id?: string;
  applies_to: "loading" | "delivery";
  kind: ExceptionKind;
  product_id?: string | null;
  delivery_type?: "drop" | "pump_off" | null;
  ground_type?: "agt" | "bgt" | null;
  terminal_id?: string | null;
  location_id?: string | null;
  limit_minutes: number;
};

/** What the stop in front of the driver is. Anything unknown is left out and simply matches nothing. */
export type StopContext = {
  productIds?: (string | null | undefined)[];
  deliveryType?: string | null;
  grounds?: (string | null | undefined)[];
  terminalId?: string | null;
  locationId?: string | null;
};

export function exceptionMatches(e: TimeException, applies: "loading" | "delivery", ctx: StopContext): boolean {
  if (e.applies_to !== applies) return false;
  switch (e.kind) {
    case "product": return !!e.product_id && (ctx.productIds ?? []).includes(e.product_id);
    case "pump_drop": return !!e.delivery_type && ctx.deliveryType === e.delivery_type;
    case "ground": return !!e.ground_type && (ctx.grounds ?? []).includes(e.ground_type);
    case "site": return applies === "loading"
      ? !!e.terminal_id && ctx.terminalId === e.terminal_id
      : !!e.location_id && ctx.locationId === e.location_id;
  }
}

export type ResolvedLimit = { minutes: number; because: TimeException | null };

/** The limit that applies: the company number, or the longest matching exception if that is longer. */
export function resolveLimit(base: number, applies: "loading" | "delivery", exceptions: TimeException[] | null | undefined, ctx: StopContext): ResolvedLimit {
  let best: ResolvedLimit = { minutes: base, because: null };
  for (const e of exceptions ?? []) {
    if (!exceptionMatches(e, applies, ctx)) continue;
    const m = Number(e.limit_minutes);
    if (Number.isFinite(m) && m > best.minutes) best = { minutes: m, because: e };
  }
  return best;
}
