import { test } from "node:test";
import assert from "node:assert/strict";
import { petitionPushText, pilotPendingPushText } from "./pushText.ts";

test("the push has a first name, the shift and the running total", () => {
  assert.deepEqual(petitionPushText("Jonathan Reed Green", "night", 12), { title: "New petition signature", body: "Jonathan (night shift) signed. 12 signatures now." });
  assert.equal(petitionPushText("Seth Perry", null, 1).body, "Seth signed. 1 signature now.");
  assert.equal(petitionPushText("  ", "day", 3).body, "Someone (day shift) signed. 3 signatures now.");
});

test("the approval push names the driver and says what to do", () => {
  assert.deepEqual(pilotPendingPushText("Jonathan Green"), { title: "Pilot driver waiting for approval", body: "Jonathan asked for the app. Approve them in the Dash to give them Gemini's equipment." });
  assert.match(pilotPendingPushText("").body, /^A driver asked/);
});
