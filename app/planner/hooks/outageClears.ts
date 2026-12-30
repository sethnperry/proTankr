// app/planner/hooks/outageClears.ts
//
// Taking a terminal report down early: one report, or every active product report for a terminal and product. Split out
// of useTerminalOutageReports.ts (re-exported there), which holds the posting and the banner.

import { supabase } from "@/lib/supabase/client";
import type { OutageReportType } from "./useTerminalOutageReports";

/** Deletes one report early, instead of waiting for its natural checkpoint
 * expiry -- only succeeds for the reporter's own report (RLS-enforced, see
 * the 20260829000000 migration); a stray call for someone else's report
 * simply deletes 0 rows. */
export async function clearOutageReport(reportId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from("terminal_outage_reports").delete().eq("report_id", reportId);
  return { error: error ? error.message : null };
}

/**
 * Clears every active out_of_product report for this terminal+product,
 * regardless of who filed it -- used by RackProductStatusModal.tsx's own
 * "Mark Available" (STUD represents the terminal's own current physical
 * status, not any one driver's personal claim, so it should be able to
 * clear a peer's report too). Relies on the broader
 * terminal_outage_reports_delete_product_any RLS policy (see the
 * 20260906000000 migration) -- clearOutageReport's own reporter-only
 * policy alone wouldn't reach a report someone else filed. Deliberately
 * restricted to "out_of_product" only, even though the parameter exists
 * for clarity -- out_of_allocation is company-specific, not something
 * STUD (a physical-terminal-status tool) has any business clearing; no
 * caller should ever pass anything else.
 */
export async function clearOutageReportsForProduct(
  terminalId: string,
  productId: string,
  reportType: OutageReportType = "out_of_product"
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("terminal_outage_reports")
    .delete()
    .eq("terminal_id", terminalId)
    .eq("product_id", productId)
    .eq("report_type", reportType);
  return { error: error ? error.message : null };
}

