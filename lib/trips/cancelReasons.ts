// lib/trips/cancelReasons.ts
//
// Why a load was cancelled. Reasons compound (traffic, then a rack hop, then
// a long wait for gauging, then still no allocation), so a cancel records a
// list, in the order the driver picked them. The terminal-issue codes match
// lib/trips/terminalIssues.ts so reports can group them together.

export type CancelReasonCode =
  | "out_of_allocation"
  | "out_of_product"
  | "long_line"
  | "terminal_gauging"
  | "terminal_issue"
  | "rack_hopping"
  | "traffic"
  | "hours_of_service"
  | "weather"
  | "equipment"
  | "dispatch_cancelled"
  | "customer_cancelled"
  | "entered_by_mistake"
  | "other";

export const CANCEL_REASONS: { code: CancelReasonCode; label: string; group: "Terminal" | "Road" | "Other" }[] = [
  { code: "out_of_allocation", label: "Out of Allocation", group: "Terminal" },
  { code: "out_of_product", label: "Out of Product", group: "Terminal" },
  { code: "long_line", label: "Long Line", group: "Terminal" },
  { code: "terminal_gauging", label: "Terminal Gauging / Sourcing Reset", group: "Terminal" },
  { code: "terminal_issue", label: "Terminal Issue", group: "Terminal" },
  { code: "rack_hopping", label: "Rack Hopping", group: "Terminal" },
  { code: "traffic", label: "Traffic", group: "Road" },
  { code: "hours_of_service", label: "Out of Hours (HOS)", group: "Road" },
  { code: "weather", label: "Weather", group: "Road" },
  { code: "equipment", label: "Equipment Problem", group: "Road" },
  { code: "dispatch_cancelled", label: "Dispatch Cancelled", group: "Other" },
  { code: "customer_cancelled", label: "Customer Cancelled", group: "Other" },
  { code: "entered_by_mistake", label: "Entered by Mistake", group: "Other" },
  { code: "other", label: "Other", group: "Other" },
];

/** A company-written reason carries its words in the code, so old cancels read right wherever they are shown. */
export const CANCEL_CUSTOM_PREFIX = "x:";
export const customCancelCode = (label: string): string => `${CANCEL_CUSTOM_PREFIX}${label.trim().slice(0, 60)}`;
export const isCustomCancelCode = (code: string | null | undefined): boolean => !!code && code.startsWith(CANCEL_CUSTOM_PREFIX);

/** The six big one-tap buttons in the standard list. */
export const STANDARD_QUICK = ["out_of_allocation", "out_of_product", "long_line", "hours_of_service", "traffic", "other"];
export const MAX_QUICK = 6;

/** What a company saves when it edits the list: every reason in order, built-ins renamed or hidden, its own added. */
export type CancelReasonEdit = { code: string; label: string; hidden?: boolean; quick?: boolean };

export const standardCancelEdit = (): CancelReasonEdit[] => {
  const byCode = new Map(CANCEL_REASONS.map((r) => [r.code as string, r]));
  const quick = STANDARD_QUICK.flatMap((c) => (byCode.get(c) ? [{ code: c, label: byCode.get(c)!.label, quick: true }] : []));
  const rest = CANCEL_REASONS.filter((r) => !STANDARD_QUICK.includes(r.code)).map((r) => ({ code: r.code as string, label: r.label, quick: false }));
  return [...quick, ...rest];
};

// The company's list, set once at app start (IssueOptionsSync). Null = the standard list.
let config: CancelReasonEdit[] | null = null;
export function setCancelReasonConfig(next: CancelReasonEdit[] | null | undefined): void {
  config = Array.isArray(next) && next.length ? next : null;
}

// Terminal issues the company turned off also leave the cancel list.
const TERMINAL_CODES = new Set(["out_of_allocation", "out_of_product", "long_line", "terminal_issue"]);

export function cancelReasonLabel(code: string): string {
  if (isCustomCancelCode(code)) return code.slice(CANCEL_CUSTOM_PREFIX.length);
  const mine = config?.find((r) => r.code === code)?.label?.trim();
  return mine || CANCEL_REASONS.find((r) => r.code === code)?.label || code;
}

/** What the driver is offered: big buttons first, then the rest. `issueOn` says whether a terminal issue is turned on. */
export function cancelReasonList(issueOn: (code: string) => boolean = () => true, edit: CancelReasonEdit[] | null = config): { quick: CancelReasonEdit[]; rest: CancelReasonEdit[] } {
  const all = (edit && edit.length ? edit : standardCancelEdit())
    .filter((r) => !r.hidden && r.label.trim() && (!TERMINAL_CODES.has(r.code) || issueOn(r.code)));
  const quick = all.filter((r) => r.quick).slice(0, MAX_QUICK);
  return { quick, rest: all.filter((r) => !quick.includes(r)) };
}

// "Traffic → Rack Hopping → Out of Allocation", in the order picked.
export function cancelReasonsText(codes: string[] | null | undefined): string {
  return (codes ?? []).map(cancelReasonLabel).join(" → ");
}

// The terminal issue an unfinished rack is closed with, for the PTD.
export function rackReasonFor(codes: string[]): string {
  const terminal = ["out_of_allocation", "out_of_product", "long_line", "terminal_issue"];
  return codes.find((c) => terminal.includes(c)) ?? "other";
}

// How many cancelled loads list each reason, most common first.
export function reasonCounts(trips: { trip: { cancel_reasons?: string[] | null } }[]): { code: string; count: number }[] {
  const n = new Map<string, number>();
  for (const { trip } of trips) for (const c of new Set(trip.cancel_reasons ?? [])) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count);
}
