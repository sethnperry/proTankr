"use client";
// app/planner/components/startLoad/usePlanPreselect.ts
//
// Part of StartLoadSheet.tsx: one saved plan is the obvious choice, so preselect it. Presets can arrive after the
// card opens, so this runs whenever they change and only fills an empty choice.

import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { StartLoadValues } from "./types";

export function usePlanPreselect(open: boolean, skip: boolean, presets: { slot: number }[], setV: Dispatch<SetStateAction<StartLoadValues>>) {
  useEffect(() => {
    if (!open || skip || presets.length !== 1) return;
    setV((s) => (s.planSlot == null ? { ...s, planSlot: presets[0].slot } : s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presets]);
}
