"use client";
// app/planner/components/issues/ReportProblemHost.tsx
//
// One copy of the report sheet per dashboard (mounted by the shared footer). Anything can open it with
// openReportProblem(); it also sends any reports waiting on the phone when the app opens or the signal returns.

import React, { useEffect, useState } from "react";
import { useDashIdentity } from "@/lib/ui/driver/useDashIdentity";
import { APP_VERSION, useTicketFlush } from "@/lib/issues/client";
import { supabase } from "@/lib/supabase/client";
import { REPORT_EVENT, ReportProblemSheet } from "./ReportProblemSheet";

export function ReportProblemHost() {
  const id = useDashIdentity();
  const [open, setOpen] = useState(false);
  useTicketFlush(id.userId || null);
  // Tell ProTankr which build this phone is on, at most every six hours (active users and version adoption read from it).
  useEffect(() => {
    if (!id.userId) return;
    try {
      const k = `proTankr:u:${id.userId}:ping`, last = Number(localStorage.getItem(k) ?? 0);
      if (Date.now() - last < 6 * 3_600_000) return;
      localStorage.setItem(k, String(Date.now()));
    } catch { /* storage blocked: ping anyway */ }
    void supabase.rpc("ping_app", { p_version: APP_VERSION ?? "dev", p_standalone: window.matchMedia?.("(display-mode: standalone)").matches ?? false });
  }, [id.userId]);
  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener(REPORT_EVENT, h);
    return () => window.removeEventListener(REPORT_EVENT, h);
  }, []);
  if (!id.userId) return null;
  return <ReportProblemSheet open={open} onClose={() => setOpen(false)} userId={id.userId} companyId={id.companyId || null} role={id.role} />;
}
