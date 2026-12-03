import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelMovePatch, diffMove, editPatch, editSummary } from "./moveEdits.ts";
import type { EmptyMoveRow } from "../trips/types.ts";

const names = { truck: (id: string | null) => (id ? `T${id}` : null), trailer: (id: string | null) => (id ? `R${id}` : null), place: (id: string | null, t: string | null) => (id === "d" ? "Dealership" : id === "y" ? "Yard 2" : t) };
const row = { move_id: "m", truck_id: "1", trailer_id: "9", from_place_id: null, from_text: "Tampa", to_place_id: "d", to_text: null, planned_note: null, edit_log: [], original_plan: null } as unknown as EmptyMoveRow;

test("no change gives no patch", () => {
  assert.equal(editPatch(row, row, { by: "me", atIso: "t", reason: null, note: null, names }), null);
});
test("changing the destination keeps the plan once and logs the change", () => {
  const p1 = editPatch(row, { ...row, to_place_id: "y" }, { by: "me", atIso: "2027-01-05T22:42:00Z", reason: "closed", note: "gate locked", names })!;
  assert.equal((p1.original_plan as { to: string }).to, "Dealership");
  assert.equal((p1.edit_log as unknown[]).length, 1);
  const after1 = { ...row, ...p1 } as unknown as EmptyMoveRow;
  const p2 = editPatch(after1, { ...after1, trailer_id: null }, { by: "me", atIso: "t2", reason: "dispatch", note: null, names })!;
  assert.equal((p2.original_plan as { to: string }).to, "Dealership", "the first plan is never overwritten");
  assert.equal((p2.edit_log as unknown[]).length, 2);
  assert.deepEqual(diffMove(row, { ...row, trailer_id: null }, names).map((c) => c.field), ["trailer"]);
});
test("cancel is kept on the record and the summary reads plainly", () => {
  const c = cancelMovePatch(row, { by: "me", atIso: "t", reason: "traffic", note: null });
  assert.equal(c.ended_at, "t"); assert.equal(c.billable, false);
  const p = editPatch(row, { ...row, to_place_id: "y" }, { by: "me", atIso: "2027-01-05T22:42:00Z", reason: "closed", note: null, names })!;
  const lines = editSummary(p.edit_log as never, () => "6:42 PM");
  assert.equal(lines[0], "Changed by the driver at 6:42 PM · Gate or site closed");
  assert.equal(lines[1], "   To: Dealership → Yard 2");
});
