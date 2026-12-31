// app/planner/components/equipment/attachToFleet.ts
//
// Attaches a document that is already saved on one truck to every other active truck: the pages are copied inside
// storage (no second upload from the phone) and each truck gets its own attachment rows and its own date.

import { supabase } from "@/lib/supabase/client";
import { nextPageOrders, planFleetPermits, type FleetTruck } from "@/lib/equipment/fleetDoc";

const BUCKET = "equipment-docs";

/** The company's other active trucks, for the "attach to all" count. */
export async function otherActiveTrucks(companyId: string, exceptTruckId: string): Promise<FleetTruck[]> {
  const { data } = await supabase.from("trucks").select("truck_id, truck_name").eq("company_id", companyId).eq("active", true).neq("truck_id", exceptTruckId).order("truck_name");
  return ((data ?? []) as { truck_id: string; truck_name: string | null }[]).map((t) => ({ id: t.truck_id, name: t.truck_name ?? "Truck" }));
}

export type FleetResult = { done: number; failed: { name: string; error: string }[] };

export async function attachToFleet(o: {
  companyId: string; typeId: string; typeName: string; firstTruckId: string; trucks: FleetTruck[];
  /** The pages already saved on the first truck: storage path and file details, in order. */
  pages: { path: string; name: string; mime: string }[];
  date: string | null; userId: string | null;
}): Promise<FleetResult> {
  const { data: perms } = await supabase.from("equipment_permits").select("equipment_permit_id, truck_id").eq("company_id", o.companyId).eq("permit_type_id", o.typeId).not("truck_id", "is", null);
  const plan = planFleetPermits(o.trucks, o.firstTruckId, ((perms ?? []) as { equipment_permit_id: string; truck_id: string }[]).map((p) => ({ permitId: p.equipment_permit_id, truckId: p.truck_id })), o.date);
  const { data: have } = await supabase.from("equipment_attachments").select("equipment_id, page_order").eq("company_id", o.companyId).eq("equipment_type", "truck").eq("permit_type_id", o.typeId);
  const orders = nextPageOrders(plan.others.map((t) => t.id), ((have ?? []) as { equipment_id: string; page_order: number }[]).map((a) => ({ truckId: a.equipment_id, order: a.page_order })));

  const result: FleetResult = { done: 0, failed: [] };
  for (const t of plan.others) {
    const copied: string[] = [];
    try {
      let order = orders.get(t.id) ?? 0;
      for (const pg of o.pages) {
        const ext = (pg.name.split(".").pop() || "jpg").toLowerCase();
        const id = crypto.randomUUID();
        const dest = `${o.companyId}/truck/${t.id}/permit_${o.typeId}/${id}.${ext}`;
        const cp = await supabase.storage.from(BUCKET).copy(pg.path, dest);
        if (cp.error) throw cp.error;
        copied.push(dest);
        const ins = await supabase.from("equipment_attachments").insert({
          id, company_id: o.companyId, equipment_type: "truck", equipment_id: t.id, category: o.typeId, category_label: o.typeName, permit_type_id: o.typeId,
          file_path: dest, original_name: pg.name, mime_type: pg.mime, page_order: order++, uploaded_by: o.userId,
        });
        if (ins.error) throw ins.error;
      }
      const up = plan.toUpdate.find((u) => u.truckId === t.id);
      if (up) {
        const r = await supabase.from("equipment_permits").update({ expiration_date: o.date }).eq("equipment_permit_id", up.permitId);
        if (r.error) throw r.error;
      } else if (plan.toInsert.includes(t.id)) {
        const r = await supabase.from("equipment_permits").insert({ company_id: o.companyId, permit_type_id: o.typeId, expiration_date: o.date, enforcement_date: null, truck_id: t.id, trailer_id: null });
        if (r.error) throw r.error;
      }
      result.done++;
    } catch (e: any) {
      // Pages copied for this truck before the failure are taken back out so it isn't left with half a document.
      if (copied.length) {
        await supabase.storage.from(BUCKET).remove(copied);
        await supabase.from("equipment_attachments").delete().in("file_path", copied);
      }
      result.failed.push({ name: t.name, error: e?.message ?? "Couldn't attach" });
    }
  }
  return result;
}
