"use client";
// app/components/SiteTracker.tsx
//
// Counts page views on the public site (not the app: the app's own pages are signed-in work, not traffic).

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/track/track";

const PUBLIC = /^\/($|pricing|about|get-the-app|for-drivers|for-fleets|learn|install)/;

export default function SiteTracker() {
  const path = usePathname();
  useEffect(() => { if (PUBLIC.test(path ?? "")) track("page_view"); }, [path]);
  return null;
}
