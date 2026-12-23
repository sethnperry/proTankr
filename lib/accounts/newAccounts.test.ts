import test from "node:test";
import assert from "node:assert/strict";
import { accountState, newAccountPushText, type NewAccount } from "./newAccounts.ts";

const base: NewAccount = { user_id: "u", created_at: "2026-12-19T06:58:00Z", email: "a@b.com", confirmed: false, last_sign_in_at: null, name: null, companies: null, kind: "signed up" };

test("an account with no company that never confirmed says so", () => {
  assert.equal(accountState(base), "No company yet · never confirmed, never signed in");
});
test("a confirmed account that never signed in, and one in a company", () => {
  assert.equal(accountState({ ...base, confirmed: true }), "No company yet · never signed in");
  assert.equal(accountState({ ...base, confirmed: true, last_sign_in_at: "2026-12-20T00:00:00Z", companies: "Gemini (driver)" }), "Gemini (driver)");
});
test("the push names who, how they arrived and what they are", () => {
  assert.deepEqual(newAccountPushText(base), { title: "New account · Signed up", body: "a@b.com. No company yet · never confirmed, never signed in." });
  assert.equal(newAccountPushText({ ...base, kind: "invited", name: "Ben", companies: "Gemini (driver)", confirmed: true, last_sign_in_at: "x" }).body, "Ben (a@b.com). Gemini (driver).");
});
