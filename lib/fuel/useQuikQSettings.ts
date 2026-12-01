"use client";
// lib/fuel/useQuikQSettings.ts
//
// The QuikQ launch target from platform_settings. Fails open to the defaults (Android package com.quikq.mobile).

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { DEFAULT_QUIKQ_SETTINGS, QUIKQ_SETTING_KEY, parseQuikQSettings, type QuikQSettings } from "./quikq";

export function useQuikQSettings(active: boolean): QuikQSettings {
  const [s, setS] = useState<QuikQSettings>(DEFAULT_QUIKQ_SETTINGS);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase.from("platform_settings").select("value").eq("key", QUIKQ_SETTING_KEY).maybeSingle();
        if (alive && !error && data) setS(parseQuikQSettings(data.value));
      } catch { /* keep the defaults */ }
    })();
    return () => { alive = false; };
  }, [active]);
  return s;
}
