// lib/track/gate.ts
//
// What the site tracker is allowed to count. Pure rules (no browser objects), so they can be tested.

/**
 * Public marketing pages. The pilot pages (/pilot, the petition and its flyer destination) are deliberately NOT here:
 * visits from the printed flyer are not marketing traffic and must not be counted.
 */
export const PUBLIC = /^\/($|pricing|about|get-the-app|for-drivers|for-fleets|learn|install)/;

export const shouldCountPath = (path: string | null | undefined): boolean => PUBLIC.test(path ?? "");

/** Where the flags live: the owner's browser flag in localStorage, the pilot skip in this tab's sessionStorage. */
export type FlagStore = { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void };
export const NOTRACK_KEY = "proTankr:notrack";
export const SKIP_KEY = "proTankr:skiptrack";

/**
 * Reads the address's query string once per page.
 *  ?notrack=1 turns tracking off on this browser for good; ?notrack=0 turns it back on.
 *  ?src=pilot (the pilot onboarding email's install link) skips every page view for the rest of this tab's session.
 */
export function applyUrlFlags(search: string, session: FlagStore, local: FlagStore): void {
  const q = new URLSearchParams(search);
  const n = q.get("notrack");
  if (n === "1") local.set(NOTRACK_KEY, "1");
  else if (n === "0") local.remove(NOTRACK_KEY);
  if (q.get("src") === "pilot") session.set(SKIP_KEY, "1");
}

export const trackingOff = (session: FlagStore, local: FlagStore): boolean => local.get(NOTRACK_KEY) === "1" || session.get(SKIP_KEY) === "1";

/** Browser stores that never throw: a blocked storage just means the flag can't be remembered. */
export function webStore(kind: "session" | "local"): FlagStore {
  const s = () => (kind === "session" ? window.sessionStorage : window.localStorage);
  return {
    get: (k) => { try { return s().getItem(k); } catch { return null; } },
    set: (k, v) => { try { s().setItem(k, v); } catch { /* best effort */ } },
    remove: (k) => { try { s().removeItem(k); } catch { /* best effort */ } },
  };
}
