import { test } from "node:test";
import assert from "node:assert/strict";
import { codeUsable, newPilotCode, normalizeCode } from "./code.ts";

test("codes normalize and generate without look-alikes", () => {
  assert.equal(normalizeCode(" ab-12 cd "), "AB12CD");
  assert.equal(normalizeCode(null), "");
  const c = newPilotCode(() => 0.5);
  assert.equal(c.length, 8);
  assert.ok(!/[01OI]/.test(newPilotCode(Math.random, 200)));
});
test("revoked or inactive codes are not usable", () => {
  assert.equal(codeUsable({ active: true, revoked_at: null }), true);
  assert.equal(codeUsable({ active: false, revoked_at: null }), false);
  assert.equal(codeUsable({ active: true, revoked_at: "2027-01-01" }), false);
  assert.equal(codeUsable(null), false);
});
