import test from "node:test";
import assert from "node:assert/strict";
import { buildTicket, canSubmit, reachesOwnerQueue, queueOrder, myOrder, pushTrail, enqueue, dequeue } from "./issues.ts";

const base = { reporterId: "u", companyId: "c", role: "driver", type: "app" as const, category: "Other", severity: "problem" as const, body: "  hi   there ", context: {} };
test("buildTicket: tidy text, a category that exists, a bounded trail", () => {
  const r = buildTicket({ ...base, category: "nonsense", context: { actions: Array.from({ length: 60 }, (_, i) => `a${i}`), errors: ["x".repeat(900)] } });
  assert.equal(r.body, "hi there");
  assert.equal(r.category, "Other");
  assert.equal((r.context.actions as string[]).length, 25);
  assert.equal((r.context.errors as string[])[0].length, 300);
});
test("buildTicket: a huge context is cut down, not refused", () => {
  const r = buildTicket({ ...base, context: { trip: { blob: "y".repeat(9000) }, actions: ["a"] } });
  assert.equal(r.context.trip, null);
  assert.equal(r.context.truncated, true);
});
test("canSubmit: blocking needs no note; a problem needs words or a photo", () => {
  assert.equal(canSubmit({ body: "", severity: "blocking" }), true);
  assert.equal(canSubmit({ body: "", severity: "problem" }), false);
  assert.equal(canSubmit({ body: "", severity: "problem", attachments: [1] }), true);
  assert.equal(canSubmit({ body: "x", severity: null }), false);
});
test("owner queue: app problems and blocking always; field problems only after the wait", () => {
  const now = Date.parse("2026-12-05T12:00:00Z");
  const t = (o: object) => ({ type: "field" as const, severity: "problem" as const, status: "new" as const, created_at: "2026-12-05T11:00:00Z", ...o });
  assert.equal(reachesOwnerQueue(t({ type: "app" }), now, 12), true);
  assert.equal(reachesOwnerQueue(t({ severity: "blocking" }), now, 12), true);
  assert.equal(reachesOwnerQueue(t({}), now, 12), false);
  assert.equal(reachesOwnerQueue(t({ created_at: "2026-12-04T20:00:00Z" }), now, 12), true);
  assert.equal(reachesOwnerQueue(t({ created_at: "2026-12-04T20:00:00Z", status: "triaged" }), now, 12), false);
  assert.equal(reachesOwnerQueue(t({ type: "app", status: "resolved" }), now, 12), false);
});
test("queueOrder: blocking, then new, then oldest", () => {
  const rows = [
    { id: 1, severity: "idea", status: "new", created_at: "2026-12-01T00:00:00Z" },
    { id: 2, severity: "problem", status: "triaged", created_at: "2026-12-01T00:00:00Z" },
    { id: 3, severity: "problem", status: "new", created_at: "2026-12-03T00:00:00Z" },
    { id: 4, severity: "problem", status: "new", created_at: "2026-12-02T00:00:00Z" },
    { id: 5, severity: "blocking", status: "in_progress", created_at: "2026-12-04T00:00:00Z" },
  ] as const;
  assert.deepEqual(queueOrder([...rows] as any).map((r: any) => r.id), [5, 4, 3, 2, 1]);
});
test("myOrder: open first, newest first", () => {
  const r = myOrder([{ status: "resolved", created_at: "2026-12-04" }, { status: "new", created_at: "2026-12-01" }, { status: "new", created_at: "2026-12-03" }] as any);
  assert.deepEqual(r.map((x: any) => x.created_at), ["2026-12-03", "2026-12-01", "2026-12-04"]);
});
test("trail: bounded, no repeats", () => {
  let t: string[] = [];
  for (let i = 0; i < 40; i++) t = pushTrail(t, `tap ${i}`);
  t = pushTrail(t, "tap 39");
  assert.equal(t.length, 25);
  assert.equal(t[24], "tap 39");
});
test("queue: replace by id, cap, remove", () => {
  const row = buildTicket(base);
  let q = enqueue([], { id: "a", row, at: 1, tries: 0 });
  q = enqueue(q, { id: "a", row, at: 2, tries: 1 });
  assert.equal(q.length, 1);
  for (let i = 0; i < 30; i++) q = enqueue(q, { id: `x${i}`, row, at: i, tries: 0 });
  assert.equal(q.length, 20);
  assert.equal(dequeue(q, "x29").length, 19);
});
