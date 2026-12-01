"use client";
// lib/fuel/useQuikQReturn.ts
//
// Fires once when the driver comes back to the app after tapping QuikQ: the page was hidden and is visible again inside
// the return window, or the app reloaded inside it. The marker is cleared the moment it fires (or goes stale), so
// nothing nags: one sheet per launch, and an abandoned launch just expires.

import { useEffect, useRef } from "react";
import { clearLaunchMarker, markerIsLive, readLaunchMarker } from "./quikq";

export function useQuikQReturn(i: { userId: string | null | undefined; stopId: string | null | undefined; windowMin: number; onReturn: () => void }) {
  const { userId, stopId, windowMin } = i;
  const cb = useRef(i.onReturn);
  const mountChecked = useRef<string | null>(null);
  cb.current = i.onReturn;

  useEffect(() => {
    if (!userId || !stopId) return;
    let wentHidden = false;
    const check = () => {
      const m = readLaunchMarker(userId);
      if (!m) return;
      if (!markerIsLive(m, stopId, Date.now(), windowMin)) {
        if (m.stopId !== stopId || Date.now() - m.at > windowMin * 60_000) clearLaunchMarker(userId);
        return;
      }
      clearLaunchMarker(userId);
      cb.current();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") { wentHidden = true; return; }
      if (wentHidden) { wentHidden = false; check(); }
    };
    // A reload (the browser dropped the page while QuikQ was in front) comes back as a fresh mount.
    // Once per stop: a setting that loads late must not re-run this and fire the sheet right after the tap.
    if (document.visibilityState === "visible" && mountChecked.current !== stopId) { mountChecked.current = stopId; check(); }
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [userId, stopId, windowMin]);
}
