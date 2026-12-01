// app/planner/utils/apiBasis.test.ts
//
// Rules (driver spec, 2026-09-29):
//   no history -> product min; reading <= 7 days -> that reading as-is;
//   older -> terminal min (never product min once history exists).
// Color is age only: <=6h green, <=12h white, <=24h orange, older red.

import { test } from "node:test";
import assert from "node:assert/strict";

import { resolveApiBasis, apiTierColor } from "./apiBasis.ts";

const NOW = Date.parse("2026-09-08T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3600 * 1000).toISOString();

const BASE = {
  alphaPerF: 0.0004,
  api60Ref: 40,
  apiMin: 35,
  minApiObserved: null as number | null,
  lastApi: null as number | null,
  lastTempF: null as number | null,
  lastApiUpdatedAt: null as string | null,
  tuned: null as { api: number; tempF: number } | null,
  nowMs: NOW,
};

test("tuned reading wins outright", () => {
  const b = resolveApiBasis({ ...BASE, lastApi: 42, lastTempF: 60, lastApiUpdatedAt: hoursAgo(1), tuned: { api: 36.7, tempF: 92.6 } });
  assert.equal(b.tier, "tuned");
  assert.equal(b.displayApi, 36.7);
});

test("first load at a terminal (no history) uses product min and says so", () => {
  const b = resolveApiBasis({ ...BASE });
  assert.equal(b.displayApi, 35);
  assert.equal(b.api60, 35);
  assert.equal(b.tier, "low");
  assert.equal(b.hasHistory, false);
});

test("product min falls back to api_60 when api_min isn't seeded", () => {
  const b = resolveApiBasis({ ...BASE, apiMin: null });
  assert.equal(b.displayApi, 40);
});

test("the Marathon case: a day-old reading is used as-is, not the terminal min", () => {
  // 60.55 last night, terminal min 59.5 -> plan on 60.55 (orange/red color only).
  const b = resolveApiBasis({ ...BASE, api60Ref: 60, apiMin: 55, lastApi: 60.55, lastTempF: 60, minApiObserved: 59.5, lastApiUpdatedAt: hoursAgo(20) });
  assert.equal(b.displayApi, 60.55);
  assert.equal(b.api60, 60.55);
  assert.equal(b.tier, "medium");
  assert.equal(b.hasHistory, true);
});

test("a 6-day-old reading is still used as-is (red)", () => {
  const b = resolveApiBasis({ ...BASE, lastApi: 42, lastTempF: 60, minApiObserved: 33, lastApiUpdatedAt: hoursAgo(6 * 24) });
  assert.equal(b.displayApi, 42);
  assert.equal(b.tier, "low");
});

test("exactly 7 days old is still the reading (boundary inclusive)", () => {
  const b = resolveApiBasis({ ...BASE, lastApi: 42, lastTempF: 60, minApiObserved: 33, lastApiUpdatedAt: hoursAgo(7 * 24) });
  assert.equal(b.displayApi, 42);
});

test("older than 7 days drops to the terminal min, not the stale reading", () => {
  const b = resolveApiBasis({ ...BASE, lastApi: 45, lastTempF: 80, minApiObserved: 33, lastApiUpdatedAt: hoursAgo(8 * 24) });
  assert.equal(b.displayApi, 33);
  assert.equal(b.api60, 33);
  assert.equal(b.tier, "low");
});

test("older than 7 days never goes back to product min when the terminal ran lighter", () => {
  const b = resolveApiBasis({ ...BASE, api60Ref: 60, apiMin: 55, lastApi: 59.5, lastTempF: 60, minApiObserved: 59.5, lastApiUpdatedAt: hoursAgo(10 * 24) });
  assert.equal(b.displayApi, 59.5);
});

test("terminal min is the lower of recorded min and the last reading", () => {
  const b = resolveApiBasis({ ...BASE, lastApi: 36.4, lastTempF: 60, minApiObserved: 36.8, lastApiUpdatedAt: hoursAgo(9 * 24) });
  assert.equal(b.displayApi, 36.4);
});

test("a recorded min with no last reading counts as history", () => {
  const b = resolveApiBasis({ ...BASE, minApiObserved: 38 });
  assert.equal(b.displayApi, 38);
  assert.equal(b.hasHistory, true);
});

test("a reading with no timestamp falls to the terminal min", () => {
  const b = resolveApiBasis({ ...BASE, lastApi: 42, lastTempF: 60, minApiObserved: 39 });
  assert.equal(b.displayApi, 39);
});

test("used reading is back-corrected to 60F for density", () => {
  const b = resolveApiBasis({ ...BASE, lastApi: 42, lastTempF: 85, lastApiUpdatedAt: hoursAgo(2) });
  assert.equal(b.displayApi, 42);
  assert.ok(Math.abs(b.api60 - (42 + 0.0004 * 25)) < 1e-9);
});

test("color tiers by age: <=6h green, <=12h white, <=24h orange, older red", () => {
  const tierAt = (h: number) => resolveApiBasis({ ...BASE, lastApi: 42, lastTempF: 60, lastApiUpdatedAt: hoursAgo(h) }).tier;
  assert.equal(tierAt(1), "high");
  assert.equal(tierAt(6), "high");
  assert.equal(tierAt(7), "recent");
  assert.equal(tierAt(12), "recent");
  assert.equal(tierAt(13), "medium");
  assert.equal(tierAt(24), "medium");
  assert.equal(tierAt(25), "low");
  assert.equal(apiTierColor("high"), "#4ade80");
  assert.equal(apiTierColor("recent"), "#ffffff");
  assert.equal(apiTierColor("medium"), "#fb923c");
  assert.equal(apiTierColor("low"), "#f87171");
  assert.equal(apiTierColor("tuned"), "#ffffff");
});

import { apiRangeProblem, isPlausibleApi } from "./apiBasis.ts";
test("an API that can't be real for the product is ignored (diesel at 51)", () => {
  assert.equal(isPlausibleApi(51.2, 35), false);
  assert.equal(isPlausibleApi(38.9, 35), true);
  assert.equal(isPlausibleApi(null, 35), false);
  assert.equal(isPlausibleApi(62, null), true);
  const b = resolveApiBasis({ alphaPerF: 0.04, api60Ref: 35, apiMin: 33, minApiObserved: 51.2, lastApi: 51.2, lastTempF: 78, lastApiUpdatedAt: "2026-09-07T00:00:00Z", tuned: null, nowMs: Date.parse("2026-10-27T00:00:00Z") });
  assert.equal(b.displayApi, 33); // falls back to product min, not 51.2
  assert.equal(b.hasHistory, false);
});

test("DEF reads a slightly negative API", () => {
  assert.equal(isPlausibleApi(-1.7, -1.7), true);
  assert.equal(isPlausibleApi(-1.7, 35), false);
  assert.equal(isPlausibleApi(-30, -1.7), false);
});

test("API range block", () => {
  assert.equal(apiRangeProblem(36, 33, 39), null);
  assert.equal(apiRangeProblem(33, 33, 39), null);
  assert.equal(apiRangeProblem(41, 33, 39), null); // within the 2 point margin
  assert.equal(apiRangeProblem(31, 33, 39), null);
  assert.match(apiRangeProblem(41.1, 33, 39) ?? "", /outside this product/);
  assert.match(apiRangeProblem(30.9, 33, 39) ?? "", /outside this product/);
  assert.equal(apiRangeProblem(41, null, null), null);
  assert.equal(apiRangeProblem(-1.7, -2.04, -1.31), null);
});

import { apiAtSixty, apiRangeProblemAt } from "./apiBasis.ts";
test("a hot BOL gravity is brought back to 60 F before the range check", () => {
  const at60 = apiAtSixty(66.2, 76.8, 0.00069);
  assert.ok(at60 > 63.7 && at60 < 64.1, String(at60));
  // 66.2 API at 76.8 F is inside regular's 55-64 (+-2) range once corrected; the raw number alone was just outside.
  assert.equal(apiRangeProblemAt(66.2, 76.8, 0.00069, 55, 64), null);
  assert.ok(apiRangeProblemAt(70, 60, 0.00069, 55, 64));
});

import { checkApiReading } from "./apiBasis.ts";
test("a real winter-gasoline BOL reading is not flagged (67.6 API at 69F for regular)", () => {
  assert.equal(checkApiReading(67.6, 69, 0.00045, 55, 64, 57).level, "ok");
});
test("a reading far outside the range warns instead of blocking", () => {
  const c = checkApiReading(78, 60, 0.00045, 55, 64, 57);
  assert.equal(c.level, "warn");
});
test("only a number that cannot be an API is blocked", () => {
  assert.equal(checkApiReading(360, 60, 0.00045, 33, 39, 35).level, "block");
  assert.equal(checkApiReading(NaN, 60, 0.00045, 33, 39, 35).level, "block");
  assert.equal(checkApiReading(-1.7, 60, 0.0, -2.04, -1.31, -1.7).level, "ok"); // DEF
});
