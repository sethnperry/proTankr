import test from "node:test";
import assert from "node:assert/strict";
import { buildNeeds, dealCents, funnelRows, isStale, mrrFromSubscriptions, seatsToCents, weightedCents, type Account, type Task } from "./crm.ts";

const acct = (o: Partial<Account> = {}): Account => ({ account_id: "a", name: "Acme", stage: "pilot", source: null, sourced_by: null, seats: 0, mrr_cents: 0, notes: "", company_id: null, next_action_at: null, last_touch_at: "2026-12-01T00:00:00Z", created_at: "2026-11-01T00:00:00Z", ...o });
test("seat pricing: base covers 1 admin + 4 others", () => {
  assert.equal(seatsToCents(1, 4), 10_000);
  assert.equal(seatsToCents(1, 6), 15_000);
  assert.equal(seatsToCents(2, 4), 14_500);
  assert.equal(seatsToCents(0, 0), 0);
});
test("deal value: own figure, else from seats", () => {
  assert.equal(dealCents(acct({ mrr_cents: 20_000, seats: 3 })), 20_000);
  assert.equal(dealCents(acct({ seats: 8 })), 10_000 + 3 * 2_500);
  assert.equal(dealCents(acct()), 0);
});
test("weighted pipeline skips paying and churned", () => {
  const w = weightedCents([acct({ stage: "pilot", mrr_cents: 10_000 }), acct({ stage: "paying", mrr_cents: 99_999 }), acct({ stage: "churned", mrr_cents: 99_999 }), acct({ stage: "fleet_trial", mrr_cents: 20_000 })]);
  assert.equal(w, Math.round(10_000 * 0.35 + 20_000 * 0.6));
});
test("MRR counts active, paid subscriptions only", () => {
  assert.equal(mrrFromSubscriptions([
    { status: "active", comped: false, paid_admin_seats: 1, paid_other_seats: 4 }, { status: "active", comped: true, paid_admin_seats: 1, paid_other_seats: 4 },
    { status: "trialing", comped: false, paid_admin_seats: 1, paid_other_seats: 4 }]), 10_000);
});
test("stale: open deals quiet for over two weeks", () => {
  const now = Date.parse("2026-12-20T00:00:00Z");
  assert.equal(isStale(acct(), now), true);
  assert.equal(isStale(acct({ stage: "paying" }), now), false);
  assert.equal(isStale(acct({ last_touch_at: "2026-12-15T00:00:00Z" }), now), false);
});
test("needs: blocking, support, tickets, leads, tasks, stale, desk, in that order", () => {
  const now = Date.parse("2026-12-20T00:00:00Z");
  const tasks: Task[] = [{ task_id: "k", title: "Call John", due_at: "2026-12-19T00:00:00Z", status: "open", account_id: null, ticket_id: null, created_at: "" }, { task_id: "k2", title: "Later", due_at: "2027-01-30T00:00:00Z", status: "open", account_id: null, ticket_id: null, created_at: "" }];
  const n = buildNeeds({ nowMs: now, deskOpen: 2,
    tickets: [{ id: "1", severity: "problem", category: "P", who: "x", at: "2026-12-19T00:00:00Z" }, { id: "2", severity: "blocking", category: "B", who: "y", at: "2026-12-19T01:00:00Z" }],
    accounts: [acct({ account_id: "l", stage: "requested", name: "Lead" }), acct({ account_id: "s" })], tasks,
    support: [{ id: "u", name: "John", last: "hi", unread: 1, at: "2026-12-19T00:00:00Z" }] });
  assert.deepEqual(n.map((x) => x.kind), ["blocking", "support", "ticket", "lead", "task", "stale", "desk"]);
});
test("funnel: share of the step above", () => {
  const r = funnelRows([{ step: "visitors", n: 200 }, { step: "pricing", n: "50" }, { step: "started", n: 10 }]);
  assert.equal(r[0].pct, null);
  assert.equal(r[1].pct, 25);
  assert.equal(r[2].pct, 20);
  assert.equal(r[7].n, 0);
});
import { sourceOf, trafficSummary } from "./crm.ts";
test("traffic: sources and daily visitors", () => {
  const ev = (o: object) => ({ at: "2026-12-01T10:00:00Z", session_id: "s1", event: "page_view", path: "/", referrer: null, utm: null, ...o });
  assert.equal(sourceOf({ referrer: "https://www.google.com/search", utm: null }), "google.com");
  assert.equal(sourceOf({ referrer: "https://www.protankr.com/pricing", utm: null }), "direct");
  assert.equal(sourceOf({ referrer: null, utm: { source: "linkedin" } }), "linkedin");
  const t = trafficSummary([ev({}), ev({ path: "/pricing" }), ev({ session_id: "s2", referrer: "https://t.co/x" }), ev({ event: "signup_started" })] as any);
  assert.equal(t.views, 3);
  assert.equal(t.visitors, 2);
  assert.deepEqual(t.days, [{ day: "2026-12-01", views: 3, visitors: 2 }]);
  assert.equal(t.sources[0].k, "direct");
});
