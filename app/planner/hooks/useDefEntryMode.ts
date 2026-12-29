"use client";
// app/planner/hooks/useDefEntryMode.ts
//
// How this terminal's BOL shows DEF: specific gravity ("sg", the default) or API ("api"). One setting per terminal, shared
// by every driver, so whoever last changed it sets it for the next. Fails open to "sg".

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";

export type DefEntryMode = "sg" | "api";

export function useDefEntryMode(terminalId: string | null, userId: string | null) {
  const qc = useQueryClient();
  const key = ["defEntryMode", terminalId];
  const q = useQuery({
    queryKey: key,
    enabled: !!terminalId,
    staleTime: 60_000,
    queryFn: async (): Promise<DefEntryMode> => {
      const { data } = await supabase.from("terminal_def_entry_mode").select("mode").eq("terminal_id", terminalId!).maybeSingle();
      return (data as { mode?: string } | null)?.mode === "api" ? "api" : "sg";
    },
  });
  const setMode = useCallback((next: DefEntryMode) => {
    if (!terminalId) return;
    qc.setQueryData(key, next);
    void supabase.from("terminal_def_entry_mode")
      .upsert({ terminal_id: terminalId, mode: next, updated_at: new Date().toISOString(), updated_by: userId || null }, { onConflict: "terminal_id" })
      .then(({ error }) => { if (error) console.warn("DEF entry mode not saved:", error.message); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terminalId, userId, qc]);
  return { mode: (q.data ?? "sg") as DefEntryMode, setMode };
}
