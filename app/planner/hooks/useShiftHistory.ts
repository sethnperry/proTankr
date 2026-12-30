"use client";
// app/planner/hooks/useShiftHistory.ts
//
// The driver's shift events for the last 60 days, read from the server. Fix a shift needs the whole picture: the phone
// only keeps a few days and misses ends recorded elsewhere, which made finished shifts look forgotten.

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";

export type ShiftHistoryRow = { event_id: string; event_type: string; occurred_at: string };

export function useShiftHistory(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["shiftHistory", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<ShiftHistoryRow[]> => {
      const since = new Date(Date.now() - 60 * 86400_000).toISOString();
      const { data } = await supabase.from("shift_events").select("event_id, event_type, occurred_at")
        .eq("user_id", userId!).in("event_type", ["shift_start", "shift_end"]).gte("occurred_at", since).order("occurred_at").limit(2000);
      return (data ?? []) as ShiftHistoryRow[];
    },
  });
}
