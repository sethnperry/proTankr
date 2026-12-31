import test from "node:test";
import assert from "node:assert/strict";
import { enabledIssues, issueClearHours, issueCompanyOnly, issueEnabled, setIssueOptions } from "./issueOptions.ts";

test("with nothing set every issue is on, standard length, shared", () => {
  setIssueOptions(null);
  assert.equal(issueEnabled("long_line"), true);
  assert.equal(issueClearHours("long_line"), null);
  assert.equal(issueCompanyOnly("long_line"), false);
  assert.equal(issueCompanyOnly("out_of_allocation"), true);
});

test("a turned-off issue leaves the picker list; the others stay in order", () => {
  setIssueOptions({ rack_down: { enabled: false } });
  const list = [{ code: "long_line" }, { code: "rack_down" }, { code: "terminal_issue" }];
  assert.deepEqual(enabledIssues(list).map((i) => i.code), ["long_line", "terminal_issue"]);
  setIssueOptions(null);
});

test("clear hours are bounded and ignore junk", () => {
  setIssueOptions({ long_line: { clear_hours: 2 }, rack_down: { clear_hours: 500 }, terminal_issue: { clear_hours: 0 }, arm_down: { clear_hours: Number.NaN } });
  assert.equal(issueClearHours("long_line"), 2);
  assert.equal(issueClearHours("rack_down"), 72);
  assert.equal(issueClearHours("terminal_issue"), null);
  assert.equal(issueClearHours("arm_down"), null);
  setIssueOptions({ long_line: { company_only: true } });
  assert.equal(issueCompanyOnly("long_line"), true);
  setIssueOptions(null);
});
