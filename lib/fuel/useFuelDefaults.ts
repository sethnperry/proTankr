"use client";
// lib/fuel/useFuelDefaults.ts
//
// The driver's saved fueling defaults (profiles.fuel_default_products / fuel_default_method_id). Kept on the phone too,
// so they show at once and survive a failed read. Fails open: no defaults means the screen starts as it always did.

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { FuelProducts } from "./types";

export type FuelDefaults = { products: FuelProducts | null; methodId: string | null };
const key = (userId: string) => `proTankr:u:${userId}:fuelDefaults`;

const read = (userId: string): FuelDefaults => {
  try {
    const v = JSON.parse(localStorage.getItem(key(userId)) ?? "null");
    return { products: v?.products === "diesel" || v?.products === "diesel_def" ? v.products : null, methodId: typeof v?.methodId === "string" ? v.methodId : null };
  } catch { return { products: null, methodId: null }; }
};

export function useFuelDefaults(userId: string | null | undefined, active: boolean) {
  const [d, setD] = useState<FuelDefaults>({ products: null, methodId: null });

  useEffect(() => {
    if (!userId || !active) return;
    setD(read(userId));
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase.from("profiles").select("fuel_default_products, fuel_default_method_id").eq("user_id", userId).maybeSingle();
        if (!alive || error || !data) return;
        const row = data as { fuel_default_products: string | null; fuel_default_method_id: string | null };
        const next: FuelDefaults = {
          products: row.fuel_default_products === "diesel" || row.fuel_default_products === "diesel_def" ? row.fuel_default_products : null,
          methodId: row.fuel_default_method_id ?? null,
        };
        setD(next);
        try { localStorage.setItem(key(userId), JSON.stringify(next)); } catch { /* storage off */ }
      } catch { /* keep the phone copy */ }
    })();
    return () => { alive = false; };
  }, [userId, active]);

  const save = useCallback((patch: Partial<FuelDefaults>) => {
    if (!userId) return;
    setD((cur) => {
      const next = { ...cur, ...patch };
      try { localStorage.setItem(key(userId), JSON.stringify(next)); } catch { /* storage off */ }
      void supabase.from("profiles").update({ fuel_default_products: next.products, fuel_default_method_id: next.methodId }).eq("user_id", userId)
        .then(({ error }) => { if (error) console.warn("[fuel] saving defaults failed (kept on this phone):", error.message); });
      return next;
    });
  }, [userId]);

  return { defaults: d, saveDefaults: save };
}
