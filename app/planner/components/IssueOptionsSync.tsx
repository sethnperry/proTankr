"use client";
// app/planner/components/IssueOptionsSync.tsx
//
// Loads the company's terminal issue options and cancel reasons (Trip Settings) once and keeps them in lib/trips/issueOptions, so every
// picker and report lifetime can ask. The last copy is kept on the phone so it applies with no signal. Draws nothing.

import { useEffect } from "react";
import { supabase } from "@/lib/supabase/client";
import { setIssueOptions, type IssueOptions } from "@/lib/trips/issueOptions";
import { setCancelReasonConfig, type CancelReasonEdit } from "@/lib/trips/cancelReasons";

export default function IssueOptionsSync({ companyId }: { companyId: string | null }) {
  useEffect(() => {
    if (!companyId) return;
    const key = `proTankr:issueOptions:${companyId}`;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) { const c = JSON.parse(raw) as { issues?: IssueOptions; cancel?: CancelReasonEdit[] | null }; setIssueOptions(c.issues); setCancelReasonConfig(c.cancel); }
    } catch { /* unreadable copy */ }
    let off = false;
    void supabase.from("trip_settings").select("terminal_issue_options, cancel_reasons_config").eq("company_id", companyId).maybeSingle().then(({ data, error }) => {
      if (off || error) return; // before the migration the column is missing: standard behavior
      const row = data as { terminal_issue_options?: IssueOptions | null; cancel_reasons_config?: CancelReasonEdit[] | null } | null;
      const issues = (row?.terminal_issue_options ?? {}) as IssueOptions, cancel = row?.cancel_reasons_config ?? null;
      setIssueOptions(issues);
      setCancelReasonConfig(cancel);
      try { window.localStorage.setItem(key, JSON.stringify({ issues, cancel })); } catch { /* storage full */ }
    });
    return () => { off = true; };
  }, [companyId]);
  return null;
}
