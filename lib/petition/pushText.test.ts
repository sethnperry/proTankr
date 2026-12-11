import { test } from "node:test";
import assert from "node:assert/strict";
import { petitionPushText } from "./pushText.ts";

test("the push has a first name, the shift and the running total", () => {
  assert.deepEqual(petitionPushText("Jonathan Reed Green", "night", 12), { title: "New petition signature", body: "Jonathan (night shift) signed. 12 signatures now." });
  assert.equal(petitionPushText("Seth Perry", null, 1).body, "Seth signed. 1 signature now.");
  assert.equal(petitionPushText("  ", "day", 3).body, "Someone (day shift) signed. 3 signatures now.");
});
