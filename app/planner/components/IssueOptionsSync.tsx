"use client";
// app/planner/components/IssueOptionsSync.tsx
//
// Loads the company's terminal issue options (Trip Settings) once and keeps them in lib/trips/issueOptions, so every
// picker and report lifetime can ask. The last copy is kept on the phone so it applies with no signal. Draws nothing.

import { useEffect } from "react";
import { supabase } from "@/lib/supabase/client";
import { setIssueOptions, type IssueOptions } from "@/lib/trips/issueOptions";

export default function IssueOptionsSync({ companyId }: { companyId: string | null }) {
  useEffect(() => {
    if (!companyId) return;
    const key = `proTankr:issueOptions:${companyId}`;
    try { const raw = window.localStorage.getItem(key); if (raw) setIssueOptions(JSON.parse(raw) as IssueOptions); } catch { /* unreadable copy */ }
    let off = false;
    void supabase.from("trip_settings").select("terminal_issue_options").eq("company_id", companyId).maybeSingle().then(({ data, error }) => {
      if (off || error) return; // before the migration the column is missing: standard behavior
      const o = ((data as { terminal_issue_options?: IssueOptions | null } | null)?.terminal_issue_options ?? {}) as IssueOptions;
      setIssueOptions(o);
      try { window.localStorage.setItem(key, JSON.stringify(o)); } catch { /* storage full */ }
    });
    return () => { off = true; };
  }, [companyId]);
  return null;
}
