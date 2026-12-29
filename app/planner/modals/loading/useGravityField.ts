"use client";
// app/planner/modals/loading/useGravityField.ts
//
// An API entry that can take the BOL's specific gravity instead (DEF). The rest of the screen keeps working in API text:
// typing a gravity sets that API text, and the gravity shown is worked out from it until the driver types one.

import { useEffect, useState } from "react";
import { apiTextToSgText, sgTextToApiText } from "@/lib/def/gravity";

export function useGravityField(apiText: string, setApiText: (v: string) => void, resetKey: string, sgMode: boolean) {
  const [typed, setTyped] = useState<string | null>(null);
  useEffect(() => { setTyped(null); }, [resetKey, sgMode]);
  const value = sgMode ? (typed ?? apiTextToSgText(apiText)) : apiText;
  const onChange = (v: string) => {
    if (!sgMode) { setApiText(v); return; }
    setTyped(v);
    setApiText(sgTextToApiText(v) ?? "");
  };
  return {
    value,
    onChange,
    label: sgMode ? "Specific gravity" : "API",
    suffix: sgMode ? "SG" : undefined,
    signed: !sgMode,
  };
}
