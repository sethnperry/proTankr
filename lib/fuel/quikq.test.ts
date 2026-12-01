import test from "node:test";
import assert from "node:assert/strict";
import { androidIntentUrl, isQuikQMethod, markerIsLive, openQuikQ, parseQuikQSettings, playStoreUrl, stageQuikQ } from "./quikq.ts";
import { newFuelStop } from "./fuelFlow.ts";

const stop = () => newFuelStop({ id: "s1", companyId: "c", driverId: "d", truckId: "t", trailerId: null, tripId: null, now: "2026-12-02T10:00:00Z" });

test("the intent link carries the scheme and package, so Chrome opens the app or falls back to the Play Store", () => {
  assert.equal(androidIntentUrl("com.quikq.mobile"), "intent://#Intent;scheme=quikq;package=com.quikq.mobile;end");
  assert.equal(androidIntentUrl("com.quikq.mobile", "other"), "intent://#Intent;scheme=other;package=com.quikq.mobile;end");
  // no scheme: the plain launcher intent
  assert.equal(androidIntentUrl("com.quikq.mobile", ""), "intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.quikq.mobile;end");
  assert.equal(androidIntentUrl(""), null);
  assert.equal(androidIntentUrl("evil;end"), null);
  assert.equal(playStoreUrl("com.quikq.mobile"), "https://play.google.com/store/apps/details?id=com.quikq.mobile");
});

test("settings default to the Android package, an empty package turns the launch off", () => {
  assert.deepEqual(parseQuikQSettings(null), { androidPackage: "com.quikq.mobile", scheme: "quikq", returnWindowMin: 45 });
  assert.equal(parseQuikQSettings({ scheme: "bad scheme!" }).scheme, "");
  assert.equal(parseQuikQSettings({ android_package: "" }).androidPackage, "");
  assert.equal(parseQuikQSettings({ return_window_min: 9999 }).returnWindowMin, 45);
  assert.equal(parseQuikQSettings({ return_window_min: 20 }).returnWindowMin, 20);
});

test("only an RFID or account method named for QuikQ counts", () => {
  assert.equal(isQuikQMethod({ kind: "rfid", name: "Love's QuikQ" }), true);
  assert.equal(isQuikQMethod({ kind: "rfid", name: "QuikQ" }), true);
  assert.equal(isQuikQMethod({ kind: "rfid", name: "Love's QuickQ" }), true); // the old spelling on methods named before
  assert.equal(isQuikQMethod({ kind: "rfid", name: "Pilot RFID" }), false);
  assert.equal(isQuikQMethod({ kind: "fuel_card", name: "QuikQ" }), false);
});

test("launch: Android navigates once; other platforms and an empty package do nothing but still give the store link", () => {
  const urls: string[] = [];
  const nav = (u: string) => { urls.push(u); };
  const s = parseQuikQSettings(null);
  assert.equal(openQuikQ(s, { ua: "Mozilla/5.0 (Linux; Android 14) Chrome", navigate: nav }).attempted, true);
  assert.equal(urls.length, 1);
  assert.equal(openQuikQ(s, { ua: "Mozilla/5.0 (iPhone)", navigate: nav }).attempted, false);
  assert.equal(openQuikQ({ ...s, androidPackage: "" }, { ua: "Android", navigate: nav }).storeUrl, null);
  assert.equal(urls.length, 1);
  assert.equal(openQuikQ(s, { ua: "Android", navigate: () => { throw new Error("blocked"); } }).attempted, false);
});

test("staging keeps the stop open and fills method, odometer, product and place", () => {
  const p = stageQuikQ(stop(), { payKind: "rfid", methodId: "m1", odometer: "310,600", products: "diesel_def", pos: { lat: 1, lon: 2 } });
  assert.equal(p.status, "fueling");
  assert.equal(p.odometer, 310600);
  assert.equal(p.method_id, "m1");
  assert.equal(p.products, "diesel_def");
  assert.deepEqual([p.lat, p.lon], [1, 2]);
});

test("the return window", () => {
  const m = { stopId: "s1", at: 1_000_000 };
  assert.equal(markerIsLive(m, "s1", 1_000_000 + 10 * 60_000, 45), true);
  assert.equal(markerIsLive(m, "s1", 1_000_000 + 46 * 60_000, 45), false);
  assert.equal(markerIsLive(m, "other", 1_000_000, 45), false);
  assert.equal(markerIsLive(null, "s1", 1_000_000, 45), false);
});
