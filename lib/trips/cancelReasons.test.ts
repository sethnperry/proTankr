import test from "node:test";
import assert from "node:assert/strict";
import { cancelReasonLabel, cancelReasonList, customCancelCode, setCancelReasonConfig, standardCancelEdit } from "./cancelReasons.ts";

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
