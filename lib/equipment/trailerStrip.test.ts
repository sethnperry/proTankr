import test from "node:test";
import assert from "node:assert/strict";
import { stripSegments, residueStands, residueStandsFor } from "./trailerStrip.ts";

test("loaded, residue and empty compartments", () => {
  const s = stripSegments([{ comp: 2, size: 3000 }, { comp: 1, size: 2000 }, { comp: 3, size: 4000 }], { 1: "#eab308" }, { 3: "#fff" });
  assert.deepEqual(s.map((x) => [x.comp, x.kind]), [[1, "loaded"], [2, "empty"], [3, "residue"]]);
  assert.equal(s[0].color, "#eab308");
});
test("unknown sizes draw equal segments", () => {
  const s = stripSegments([{ comp: 1, size: null }, { comp: 2, size: null }], {}, {});
  assert.equal(s[0].size, s[1].size);
});
test("a wash after the last load clears residue", () => {
  assert.equal(residueStands("2026-10-01T00:00:00Z", "2026-10-02T00:00:00Z"), false);
  assert.equal(residueStands("2026-10-02T00:00:00Z", "2026-10-01T00:00:00Z"), true);
  assert.equal(residueStands("2026-10-02T00:00:00Z", null), true);
  assert.equal(residueStands(null, null), false);
});

test("only an interior wash cleans a tank, and only the compartments it covered", () => {
  const load = "2026-12-30T23:00:00Z";
  assert.equal(residueStandsFor(1, load, []), true, "no interior wash at all: the product is still in there (an exterior wash isn't passed in)");
  assert.equal(residueStandsFor(1, load, [{ at: "2026-12-31T06:00:00Z", comps: null }]), false, "an interior wash of every compartment");
  assert.equal(residueStandsFor(1, load, [{ at: "2026-12-31T06:00:00Z", comps: [1, 3] }]), false);
  assert.equal(residueStandsFor(2, load, [{ at: "2026-12-31T06:00:00Z", comps: [1, 3] }]), true, "compartment 2 wasn't washed");
  assert.equal(residueStandsFor(1, load, [{ at: "2026-12-30T06:00:00Z", comps: null }]), true, "a wash before the load doesn't clean it");
});
