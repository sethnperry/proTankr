// lib/trips/cancelReasons.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelReasonLabel, cancelReasonList, cancelReasonsText, customCancelCode, rackReasonFor, reasonCounts, setCancelReasonConfig, standardCancelEdit } from "./cancelReasons.ts";

test("reasons read in the order picked; rack reason is the first terminal issue", () => {
  assert.equal(cancelReasonsText(["traffic", "rack_hopping", "out_of_allocation"]), "Traffic → Rack Hopping → Out of Allocation");
  assert.equal(rackReasonFor(["traffic", "terminal_gauging", "out_of_allocation"]), "out_of_allocation");
  assert.equal(rackReasonFor(["traffic"]), "other");
});

test("reason counts count each trip once per reason", () => {
  const t = (r: string[]) => ({ trip: { cancel_reasons: r } as any });
  assert.deepEqual(reasonCounts([t(["out_of_allocation", "traffic"]), t(["out_of_allocation"]), t([])]),
    [{ code: "out_of_allocation", count: 2 }, { code: "traffic", count: 1 }]);
});

test("the standard list has six big buttons and the rest behind More", () => {
  setCancelReasonConfig(null);
  const l = cancelReasonList();
  assert.equal(l.quick.length, 6);
  assert.deepEqual(l.quick.map((r) => r.code), ["out_of_allocation", "out_of_product", "long_line", "hours_of_service", "traffic", "other"]);
  assert.equal(l.quick.length + l.rest.length, 14);
});

test("a terminal issue the company turned off leaves the cancel list", () => {
  const l = cancelReasonList((c) => c !== "long_line");
  assert.ok(![...l.quick, ...l.rest].some((r) => r.code === "long_line"));
  assert.ok([...l.quick, ...l.rest].some((r) => r.code === "traffic"));
});

test("a company's edits rename, hide, reorder and add; its own reason reads back in history", () => {
  const edit = standardCancelEdit().map((r) => (r.code === "traffic" ? { ...r, label: "Road delay" } : r.code === "weather" ? { ...r, hidden: true } : r));
  edit.push({ code: customCancelCode("Driver sick"), label: "Driver sick", quick: false });
  setCancelReasonConfig(edit);
  assert.equal(cancelReasonLabel("traffic"), "Road delay");
  assert.equal(cancelReasonLabel(customCancelCode("Driver sick")), "Driver sick");
  const all = [...cancelReasonList().quick, ...cancelReasonList().rest];
  assert.ok(!all.some((r) => r.code === "weather"));
  assert.equal(all[all.length - 1].label, "Driver sick");
  setCancelReasonConfig(null);
  assert.equal(cancelReasonLabel("traffic"), "Traffic");
});

test("no more than six big buttons however many are marked", () => {
  setCancelReasonConfig(standardCancelEdit().map((r) => ({ ...r, quick: true })));
  assert.equal(cancelReasonList().quick.length, 6);
  setCancelReasonConfig(null);
});
