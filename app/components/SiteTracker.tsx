"use client";
// app/components/SiteTracker.tsx
//
// Counts page views on the public site (not the app: the app's own pages are signed-in work, not traffic). What counts
// is decided in lib/track/gate.ts: the pilot pages are deliberately left out, as are the owner's own browsers (?notrack=1)
// and pilot onboarding sessions (?src=pilot).

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/track/track";
import { applyUrlFlags, shouldCountPath, webStore } from "@/lib/track/gate";

export default function SiteTracker() {
  const path = usePathname();
  useEffect(() => {
    try { applyUrlFlags(location.search, webStore("session"), webStore("local")); } catch { /* best effort */ }
    if (shouldCountPath(path)) track("page_view");
  }, [path]);
  return null;
}
