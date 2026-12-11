import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPilotEmail, codeThrottled, groupCode, CODE_RESEND_MS } from "./onboardEmail.ts";

test("codes group in two halves whatever the length", () => {
  assert.equal(groupCode("12345678"), "1234 5678");
  assert.equal(groupCode("123456"), "123 456");
  assert.equal(groupCode(""), "");
});
test("a second code within a minute is held back", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  assert.equal(codeThrottled(null, now), false);
  assert.equal(codeThrottled(new Date(now - 10_000).toISOString(), now), true);
  assert.equal(codeThrottled(new Date(now - CODE_RESEND_MS - 1).toISOString(), now), false);
});
test("the email leads with the install button, shows the code large, and says practice only", () => {
  const m = buildPilotEmail({ code: "12345678", confirmUrl: "https://protankr.com/auth/confirm?token_hash=x&type=invite", installUrl: "https://protankr.com/install", loginUrl: "https://protankr.com/login" });
  assert.ok(m.html.indexOf("/install") < m.html.indexOf("1234 5678"), "install button comes before the code");
  assert.match(m.html, /font-size:40px/);
  assert.match(m.html, /Do not load for maximum payload until the Company has signed/);
  assert.match(m.text, /request a new one on the sign-in page/);
  assert.doesNotMatch(m.html + m.text, /overweight tickets|six dollar|permanent access/i);
});
test("no code still produces a usable email", () => {
  const m = buildPilotEmail({ code: "", confirmUrl: "https://x/c", installUrl: "https://x/i", loginUrl: "https://x/l" });
  assert.doesNotMatch(m.html, /Your sign-in code/);
});
