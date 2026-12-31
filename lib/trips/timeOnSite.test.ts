import test from "node:test";
import assert from "node:assert/strict";
import { defaultBeginAt, siteOutcome } from "./timeOnSite.ts";

const T0 = "2026-12-31T12:00:00.000Z";
const at = (m: number) => new Date(Date.parse(T0) + m * 60_000).toISOString();

test("within the limit reports the spare minutes", () => {
  assert.deepEqual(siteOutcome({ arrivedAt: T0, finishAt: at(20), limitMin: 30 }), { kind: "within", minutes: 10 });
  assert.deepEqual(siteOutcome({ arrivedAt: T0, finishAt: at(30), limitMin: 30 }), { kind: "within", minutes: 0 });
});

test("over the limit reports the minutes over", () => {
  assert.deepEqual(siteOutcome({ arrivedAt: T0, finishAt: at(50), limitMin: 30 }), { kind: "over", minutes: 20 });
});

test("a delay already logged explains time first", () => {
  assert.deepEqual(siteOutcome({ arrivedAt: T0, finishAt: at(50), recordedDelayMin: 20, limitMin: 30 }), { kind: "within", minutes: 0 });
  assert.deepEqual(siteOutcome({ arrivedAt: T0, finishAt: at(70), recordedDelayMin: 20, limitMin: 30 }), { kind: "over", minutes: 20 });
});

test("Begin setback sits before Finish and never before Arrive", () => {
  assert.equal(defaultBeginAt(T0, at(40), 10), at(30));
  assert.equal(defaultBeginAt(T0, at(5), 10), T0);
  assert.equal(defaultBeginAt(T0, at(40), 0), at(40));
});
