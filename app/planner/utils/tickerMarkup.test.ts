import test from "node:test";
import assert from "node:assert/strict";
import { parseTicker } from "./tickerMarkup.ts";

test("the separator between parts is its own token, so it can be given room", () => {
  const t = parseTicker("Long Line · ⟨reported 14m ago⟩");
  assert.deepEqual(t.map((x) => x.tone), ["base", "sep", "gray"]);
  assert.equal(t[0].text, "Long Line");
  assert.equal(t[2].text, "reported 14m ago");
});

test("plain joins keep their spaces, and text with no separator is untouched", () => {
  assert.equal(parseTicker("Out of D2 · ⟨reported 2m ago⟩").map((x) => x.text).join(""), "Out of D2 · reported 2m ago");
  assert.deepEqual(parseTicker("Out of D2"), [{ text: "Out of D2", tone: "base" }]);
});
