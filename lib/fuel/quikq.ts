// lib/fuel/quikq.ts
//
// QuikQ fuel payments, web/PWA only. Pure helpers plus ONE launch helper, openQuikQ(), which is an experiment:
// an Android intent link may or may not open the app from a browser tab or an installed PWA. Nothing else in the
// flow depends on whether it worked, so openQuikQ can be deleted or swapped without touching anything else.

import type { FuelMethod, FuelProducts, FuelPurchase, PayKind } from "./types";

/** Platform setting (table platform_settings, key "quikq_launch"), editable on the ProTankr Dash without a deploy. */
export const QUIKQ_SETTING_KEY = "quikq_launch";
export const DEFAULT_ANDROID_PACKAGE = "com.quikq.mobile";
/** QuikQ answers quikq:// links (found by testing 2026-12-02). With the package on the intent, Chrome opens the app if it is
 *  installed and sends the driver to the Play Store page if it is not. */
export const DEFAULT_SCHEME = "quikq";
export const DEFAULT_RETURN_WINDOW_MIN = 45;

export type QuikQSettings = { androidPackage: string; scheme: string; returnWindowMin: number };
export const DEFAULT_QUIKQ_SETTINGS: QuikQSettings = { androidPackage: DEFAULT_ANDROID_PACKAGE, scheme: DEFAULT_SCHEME, returnWindowMin: DEFAULT_RETURN_WINDOW_MIN };

/** Reads the setting's jsonb. Anything missing or malformed falls back to the defaults; an empty package stays empty
 *  (that is how the launch is turned off). */
export function parseQuikQSettings(value: unknown): QuikQSettings {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const pkg = typeof v.android_package === "string" ? v.android_package.trim() : DEFAULT_ANDROID_PACKAGE;
  const win = Number(v.return_window_min);
  const scheme = typeof v.scheme === "string" ? v.scheme.trim().toLowerCase() : DEFAULT_SCHEME;
  return {
    androidPackage: pkg,
    scheme: /^[a-z][a-z0-9+.-]*$/.test(scheme) ? scheme : "",
    returnWindowMin: Number.isFinite(win) && win >= 1 && win <= 720 ? Math.round(win) : DEFAULT_RETURN_WINDOW_MIN,
  };
}

/** The company's QuikQ payment method: an RFID or account method named for it. */
export const isQuikQMethod = (m: Pick<FuelMethod, "kind" | "name"> | null | undefined): boolean =>
  !!m && (m.kind === "rfid" || m.kind === "company_account") && /quik\s*-?\s*q|quick\s*-?\s*q/i.test(m.name);

/** The one-string Android intent link. With a scheme it is a link-style intent (opens QuikQ when installed, the Play Store
 *  page when not); without one it falls back to the plain launcher intent, which only ever reached the store page. */
export function androidIntentUrl(pkg: string, scheme: string = DEFAULT_SCHEME): string | null {
  const p = pkg.trim();
  if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(p)) return null;
  const sc = scheme.trim().toLowerCase();
  if (/^[a-z][a-z0-9+.-]*$/.test(sc)) return `intent://#Intent;scheme=${sc};package=${p};end`;
  return `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${p};end`;
}

export function playStoreUrl(pkg: string): string | null {
  const p = pkg.trim();
  return /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(p) ? `https://play.google.com/store/apps/details?id=${p}` : null;
}

export const isAndroidBrowser = (ua: string): boolean => /android/i.test(ua);

export type LaunchResult = {
  /** An intent link was handed to the browser. It says nothing about whether QuikQ opened. */
  attempted: boolean;
  /** Where the "Open store page" link goes (null when there is no target). */
  storeUrl: string | null;
};

/**
 * THE launch experiment. Tries the Android intent link; on anything else (not Android, no package set) it does nothing
 * and the caller shows "Open QuikQ, then come back". Never throws.
 */
export function openQuikQ(settings: QuikQSettings, env: { ua: string; navigate: (url: string) => void } = browserEnv()): LaunchResult {
  const storeUrl = playStoreUrl(settings.androidPackage);
  const url = isAndroidBrowser(env.ua) ? androidIntentUrl(settings.androidPackage, settings.scheme) : null;
  if (!url) return { attempted: false, storeUrl };
  try {
    env.navigate(url);
    return { attempted: true, storeUrl };
  } catch {
    return { attempted: false, storeUrl };
  }
}

function browserEnv() {
  return {
    ua: typeof navigator !== "undefined" ? navigator.userAgent : "",
    navigate: (url: string) => { window.location.href = url; },
  };
}

// ── The staged stop ──────────────────────────────────────────────────────────

/** The stop with everything known before the pump: method, odometer, product and where the phone is. Status stays
 *  "fueling", so an abandoned stop is the same draft any other fuel stop is. */
export function stageQuikQ(
  p: FuelPurchase,
  e: { payKind: PayKind; methodId: string | null; odometer: string; products: FuelProducts; pos?: { lat: number; lon: number } | null },
): FuelPurchase {
  const n = Number(String(e.odometer).replace(/[,$]/g, ""));
  return {
    ...p,
    pay_kind: e.payKind,
    method_id: e.methodId,
    odometer: e.odometer.trim() !== "" && Number.isFinite(n) ? n : p.odometer,
    products: e.products,
    lat: p.lat ?? e.pos?.lat ?? null,
    lon: p.lon ?? e.pos?.lon ?? null,
  };
}

// ── The launch marker (kept on the phone) ────────────────────────────────────

export type LaunchMarker = { stopId: string; at: number };
const markerKey = (userId: string) => `proTankr:u:${userId}:quikqLaunch`;

export function writeLaunchMarker(userId: string, stopId: string, now: number, store: Pick<Storage, "setItem"> = localStorage) {
  try { store.setItem(markerKey(userId), JSON.stringify({ stopId, at: now } satisfies LaunchMarker)); } catch { /* storage off: no return sheet, the stop is still staged */ }
}
export function clearLaunchMarker(userId: string, store: Pick<Storage, "removeItem"> = localStorage) {
  try { store.removeItem(markerKey(userId)); } catch { /* ignore */ }
}
export function readLaunchMarker(userId: string, store: Pick<Storage, "getItem"> = localStorage): LaunchMarker | null {
  try {
    const m = JSON.parse(store.getItem(markerKey(userId)) ?? "null");
    return m && typeof m.stopId === "string" && Number.isFinite(m.at) ? (m as LaunchMarker) : null;
  } catch { return null; }
}

/** A marker that belongs to this stop and is still inside the return window. */
export function markerIsLive(m: LaunchMarker | null, stopId: string | null | undefined, now: number, windowMin: number): boolean {
  return !!m && !!stopId && m.stopId === stopId && now - m.at >= 0 && now - m.at <= windowMin * 60_000;
}
