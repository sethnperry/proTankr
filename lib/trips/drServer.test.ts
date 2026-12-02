import { test } from "node:test";
import assert from "node:assert/strict";
import { packetRecipientAllowed } from "./drServer.ts";

test("the Order Packet goes only to the sender, a listed address, or a listed domain", () => {
  const allow = ["billing@acme.com", "@acme-fuel.com"];
  assert.equal(packetRecipientAllowed("Me@x.com", allow, "me@x.com"), true);
  assert.equal(packetRecipientAllowed("billing@acme.com", allow, null), true);
  assert.equal(packetRecipientAllowed("anyone@acme-fuel.com", allow, null), true);
  assert.equal(packetRecipientAllowed("customer@gmail.com", allow, "me@x.com"), false);
  assert.equal(packetRecipientAllowed("x@evil-acme-fuel.com.au", allow, null), false);
  assert.equal(packetRecipientAllowed("customer@gmail.com", [], null), false);
});
