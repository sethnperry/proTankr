"use client";
// app/admin/useTimeAverages.ts
//
// The last 90 days of finished stops for the company, turned into averages for Trip Settings. Read-only; any
// failure just means no averages are shown.

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { buildTimeAverages, type AvgComp, type AvgDelivery, type AvgPickup, type AvgTank, type TimeAverages } from "@/lib/trips/timeAverages";

const DAYS = 90;
const chunk = <T,>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export function useTimeAverages(companyId: string | null, open: boolean): TimeAverages | null {
  const [avg, setAvg] = useState<TimeAverages | null>(null);
  useEffect(() => {
    if (!open || !companyId) return;
    let off = false;
    (async () => {
      try {
        const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
        const t = await supabase.from("trips").select("trip_id").eq("company_id", companyId).gte("started_at", since).limit(3000);
        const ids = ((t.data ?? []) as { trip_id: string }[]).map((x) => x.trip_id);
        if (t.error || !ids.length) return;
        const pickups: AvgPickup[] = [], deliveries: AvgDelivery[] = [], comps: AvgComp[] = [];
        await Promise.all(chunk(ids, 100).map(async (part) => {
          const [p, d, c] = await Promise.all([
            supabase.from("trip_pickups").select("pickup_id,terminal_id,arrived_at,left_at,outcome").in("trip_id", part),
            supabase.from("trip_deliveries").select("delivery_id,location_id,delivery_type,arrived_at,left_at").in("trip_id", part),
            supabase.from("trip_compartment_loads").select("pickup_id,delivery_id,product_id,tank_number").in("trip_id", part),
          ]);
          pickups.push(...((p.data ?? []) as AvgPickup[]));
          deliveries.push(...((d.data ?? []) as AvgDelivery[]));
          comps.push(...((c.data ?? []) as AvgComp[]));
        }));
        const locIds = [...new Set(deliveries.map((d) => d.location_id).filter((x): x is string => !!x))];
        const tanks: AvgTank[] = [];
        await Promise.all(chunk(locIds, 100).map(async (part) => {
          const r = await supabase.from("delivery_location_tanks").select("location_id,tank_number,ground_type").in("location_id", part);
          tanks.push(...((r.data ?? []) as AvgTank[]));
        }));
        if (!off) setAvg(buildTimeAverages({ pickups, deliveries, comps, tanks }));
      } catch { /* no averages shown */ }
    })();
    return () => { off = true; };
  }, [companyId, open]);
  return avg;
}
