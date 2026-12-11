import { test } from "node:test";
import assert from "node:assert/strict";
import { applyUrlFlags, shouldCountPath, trackingOff, type FlagStore } from "./gate.ts";

const store = (): FlagStore => { const m = new Map<string, string>(); return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }; };

test("marketing pages count, the pilot pages never do", () => {
  for (const p of ["/", "/pricing", "/about", "/about/equipment-setup", "/get-the-app", "/for-drivers", "/for-fleets", "/learn", "/install"]) assert.equal(shouldCountPath(p), true, p);
  for (const p of ["/pilot", "/pilot/anything", "/sign", "/flyer", "/planner", "/admin", "/login", "/api/track"]) assert.equal(shouldCountPath(p), false, p);
  assert.equal(shouldCountPath(null), false);
});

test("src=pilot skips the rest of the tab's session, and only that tab", () => {
  const s = store(), l = store();
  assert.equal(trackingOff(s, l), false);
  applyUrlFlags("?src=pilot", s, l);
  assert.equal(trackingOff(s, l), true);
  // a later page in the same tab has no query string and is still skipped
  applyUrlFlags("", s, l);
  assert.equal(trackingOff(s, l), true);
  // a different tab (fresh session storage, same browser) counts normally
  assert.equal(trackingOff(store(), l), false);
  // other values of src do nothing
  const s2 = store(); applyUrlFlags("?src=newsletter", s2, l); assert.equal(trackingOff(s2, l), false);
});

test("notrack=1 turns tracking off on this browser until notrack=0", () => {
  const s = store(), l = store();
  applyUrlFlags("?notrack=1", s, l);
  assert.equal(trackingOff(store(), l), true, "applies to every tab in the browser");
  applyUrlFlags("?utm_source=x", s, l);
  assert.equal(trackingOff(s, l), true, "stays off across pages");
  applyUrlFlags("?notrack=0", s, l);
  assert.equal(trackingOff(s, l), false);
});
