import test from "node:test";
import assert from "node:assert/strict";
import { removeOwnSoloCompanies } from "./removeSolo.ts";

// A tiny stand-in for the service client: tables are arrays, filters are applied in memory, deletes can be made to fail.
function fakeAdmin(db: Record<string, any[]>, opts: { failDelete?: Set<string> } = {}) {
  const log: string[] = [];
  const from = (table: string) => {
    let rows = db[table] ?? [];
    let mode: "select" | "update" | "delete" = "select";
    let patch: any = null;
    const filters: [string, any, boolean][] = [];
    const matches = () => rows.filter((r) => filters.every(([k, v, neg]) => { const hit = Array.isArray(v) ? v.includes(r[k]) : r[k] === v; return neg ? !hit : hit; }));
    const q: any = {
      select: () => q,
      eq: (k: string, v: any) => { filters.push([k, v, false]); return q; },
      in: (k: string, vs: any[]) => { filters.push([k, vs, false]); return q; },
      limit: () => q,
      neq: (k: string, v: any) => { filters.push([k, v, true]); return q; },
      update: (p: any) => { mode = "update"; patch = p; return q; },
      delete: () => { mode = "delete"; return q; },
      maybeSingle: async () => ({ data: matches()[0] ?? null, error: null }),
      then: (res: any) => {
        if (mode === "select") return Promise.resolve({ data: matches(), error: null }).then(res);
        if (mode === "update") { for (const r of matches()) Object.assign(r, patch); log.push(`update ${table}`); return Promise.resolve({ error: null }).then(res); }
        const id = matches()[0]?.company_id;
        if (opts.failDelete?.has(id)) return Promise.resolve({ error: { message: "fk" } }).then(res);
        db[table] = rows.filter((r) => !matches().includes(r)); log.push(`delete ${table} ${id}`);
        return Promise.resolve({ error: null }).then(res);
      },
    };
    return q;
  };
  return { admin: { from } as any, log };
}

const base = () => ({
  companies: [
    { company_id: "solo", owner_user_id: "u", is_solo: true },
    { company_id: "solo2", owner_user_id: "u", is_solo: true },
    { company_id: "fleet", owner_user_id: null, is_solo: false },
    { company_id: "theirs", owner_user_id: "other", is_solo: true },
  ],
  user_companies: [
    { user_id: "u", company_id: "solo" }, { user_id: "u", company_id: "solo2" }, { user_id: "u", company_id: "fleet" },
    { user_id: "x", company_id: "solo2" },
  ],
  user_settings: [{ user_id: "u", active_company_id: "solo" }],
  trucks: [{ truck_id: "t1", company_id: "solo" }, { truck_id: "t2", company_id: "fleet" }],
  trailers: [{ trailer_id: "r1", company_id: "solo" }],
  trailer_compartments: [{ trailer_id: "r1" }, { trailer_id: "r9" }],
  equipment_combos: [{ company_id: "solo" }],
  trips: [],
});

test("removes the solo company the driver alone belongs to, and points their active company at the fleet", async () => {
  const db = base();
  const { admin } = fakeAdmin(db as any);
  const r = await removeOwnSoloCompanies(admin, "u", "fleet");
  assert.deepEqual(r.removed, ["solo"]);
  assert.equal(db.user_settings[0].active_company_id, "fleet");
  assert.ok(!db.companies.some((c) => c.company_id === "solo"));
});

test("keeps a solo company that has another member, a fleet company, and anyone else's company", async () => {
  const db = base();
  const { admin } = fakeAdmin(db as any);
  const r = await removeOwnSoloCompanies(admin, "u", "fleet");
  assert.deepEqual(r.kept, ["solo2"]);
  for (const id of ["solo2", "fleet", "theirs"]) assert.ok(db.companies.some((c) => c.company_id === id), id);
});

test("a company that can't be removed is left in place and reported", async () => {
  const db = base();
  const { admin } = fakeAdmin(db as any, { failDelete: new Set(["solo"]) });
  const r = await removeOwnSoloCompanies(admin, "u", "fleet");
  assert.deepEqual(r.removed, []);
  assert.ok(r.kept.includes("solo"));
});

test("removes the solo company's own equipment too, and nothing of the fleet's", async () => {
  const db = base();
  const { admin } = fakeAdmin(db as any);
  await removeOwnSoloCompanies(admin, "u", "fleet");
  assert.deepEqual(db.trucks.map((t: any) => t.truck_id), ["t2"]);
  assert.equal(db.trailers.length, 0);
  assert.deepEqual(db.trailer_compartments.map((c: any) => c.trailer_id), ["r9"]);
  assert.equal(db.equipment_combos.length, 0);
});

test("a solo company with a trip on it is left alone, equipment and all", async () => {
  const db: any = base();
  db.trips = [{ trip_id: "x", company_id: "solo" }];
  const { admin } = fakeAdmin(db);
  const r = await removeOwnSoloCompanies(admin, "u", "fleet");
  assert.ok(r.kept.includes("solo") && !r.removed.length);
  assert.equal(db.trucks.length, 2);
});
