"use client";
// app/planner/components/issues/ReportProblemHost.tsx
//
// One copy of the report sheet per dashboard (mounted by the shared footer). Anything can open it with
// openReportProblem(); it also sends any reports waiting on the phone when the app opens or the signal returns.

import React, { useEffect, useState } from "react";
import { useDashIdentity } from "@/lib/ui/driver/useDashIdentity";
import { useTicketFlush } from "@/lib/issues/client";
import { REPORT_EVENT, ReportProblemSheet } from "./ReportProblemSheet";

export function ReportProblemHost() {
  const id = useDashIdentity();
  const [open, setOpen] = useState(false);
  useTicketFlush(id.userId || null);
  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener(REPORT_EVENT, h);
    return () => window.removeEventListener(REPORT_EVENT, h);
  }, []);
  if (!id.userId) return null;
  return <ReportProblemSheet open={open} onClose={() => setOpen(false)} userId={id.userId} companyId={id.companyId || null} role={id.role} />;
}
