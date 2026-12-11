"use client";
// lib/track/track.ts
//
// First-party site events: page views on the marketing pages and the request form's steps. A random id per browser tab,
// no cookies, nothing about the person. Fire and forget.

import { applyUrlFlags, trackingOff, webStore } from "./gate";

const KEY = "proTankr:session";
function session(): string {
  try {
    let s = sessionStorage.getItem(KEY);
    if (!s) { s = crypto.randomUUID().slice(0, 12); sessionStorage.setItem(KEY, s); }
    return s;
  } catch { return "none"; }
}
function utm() {
  try {
    const q = new URLSearchParams(location.search);
    const keep = sessionStorage.getItem("proTankr:utm");
    if (!q.get("utm_source") && keep) return JSON.parse(keep);
    const u = { source: q.get("utm_source") ?? undefined, medium: q.get("utm_medium") ?? undefined, campaign: q.get("utm_campaign") ?? undefined };
    if (u.source || u.medium || u.campaign) sessionStorage.setItem("proTankr:utm", JSON.stringify(u));
    return u;
  } catch { return {}; }
}
export function track(event: "page_view" | "signup_started" | "signup_completed") {
  try {
    // The owner's own browser (?notrack=1) and pilot onboarding sessions (?src=pilot) are never counted, for any event.
    const ss = webStore("session"), ls = webStore("local");
    applyUrlFlags(location.search, ss, ls);
    if (trackingOff(ss, ls)) return;
    const body = JSON.stringify({ event, path: location.pathname, session: session(), referrer: document.referrer || null, utm: utm() });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }));
    else void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
  } catch { /* best effort */ }
}
