// app/planner/modals/loading/apiGate.ts
//
// The API check at the end of a Finish Loading window: a number that can't be an API is refused; one well outside the
// product's usual range is flagged once and the driver's next tap uses it, because real BOLs run off the spec sheet.
import type { MutableRefObject } from "react";
import { checkApiReading } from "../../utils/apiBasis";

/** A message to show (and stop on), or null to carry on. `warned` remembers which reading was already flagged. */
export function apiGate(warned: MutableRefObject<string | null>, key: string, api: number, tempF: number, prod: any, tapAgain: string): string | null {
  const c = checkApiReading(api, tempF, prod?.alpha_per_f, prod?.api_min, prod?.api_max, prod?.api_60);
  if (c.level === "block") return c.message;
  if (c.level === "warn" && warned.current !== key) { warned.current = key; return `${c.message} ${tapAgain} to use it anyway.`; }
  return null;
}
