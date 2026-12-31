"use client";
// Re-renders a component when the company's terminal issue options load or change.

import { useSyncExternalStore } from "react";
import { issueOptionsVersion, subscribeIssueOptions } from "./issueOptions";

export function useIssueOptionsVersion(): number {
  return useSyncExternalStore(subscribeIssueOptions, issueOptionsVersion, () => 0);
}
