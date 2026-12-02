// lib/pilot/consent.ts
// The consent a pilot driver accepts. The exact text and its version are stored with the acceptance, so changing the
// wording later never rewrites what someone agreed to.
export const PILOT_CONSENT_VERSION = "2026-12-v1";
export const PILOT_CONSENT_TEXT =
  "I understand the pilot records my loads, BOLs and hours in the app. Only the pilot organizer sees my individual data. Anything shared with the company is combined and anonymized unless I agree otherwise. Access is free until the results meeting, then the organizer decides what happens next.";
