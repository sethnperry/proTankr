// lib/trips/issueOptions.ts
//
// The company's settings for each terminal issue (Long Line, Rack Down, Arm Down, Out of Product, Out of Allocation,
// Terminal Issue): whether drivers can pick it, how many hours a report stays up, and whether it is shared with
// other companies' drivers. Read from trip_settings.terminal_issue_options once at app start and held here, so the
// pickers and the report lifetimes can ask without each fetching settings. Absent = the built-in behavior.

export type IssueOption = {
  enabled?: boolean;
  /** Hours a report stays up. Absent = the standard lifetime for that issue. */
  clear_hours?: number | null;
  /** Only this company's drivers see it. Out of Allocation is always company-only. */
  company_only?: boolean;
};
export type IssueOptions = Record<string, IssueOption>;

export const MAX_CLEAR_HOURS = 72;

let current: IssueOptions = {};
let version = 0;
const listeners = new Set<() => void>();

export function setIssueOptions(next: IssueOptions | null | undefined): void {
  const clean = next && typeof next === "object" ? next : {};
  if (JSON.stringify(clean) === JSON.stringify(current)) return;
  current = clean; version += 1;
  listeners.forEach((l) => l());
}

export const issueOption = (code: string): IssueOption => current[code] ?? {};
export const issueEnabled = (code: string): boolean => issueOption(code).enabled !== false;

/** Hours from the report until it clears, or null for the standard rule. */
export function issueClearHours(code: string): number | null {
  const h = Number(issueOption(code).clear_hours);
  return Number.isFinite(h) && h >= 1 ? Math.min(h, MAX_CLEAR_HOURS) : null;
}

/** Reports of this type are kept to the reporter's company. */
export const issueCompanyOnly = (code: string): boolean => code === "out_of_allocation" || issueOption(code).company_only === true;

/** The pickers' list with the issues the company turned off taken out. */
export function enabledIssues<T extends { code: string }>(list: T[]): T[] {
  return list.filter((i) => issueEnabled(i.code));
}

/** For the client hook (lib/trips/useIssueOptions.ts): this file stays free of React so server code can use it. */
export const subscribeIssueOptions = (cb: () => void): (() => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export const issueOptionsVersion = (): number => version;
