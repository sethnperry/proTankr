// lib/pilot/consent.ts
// The consent a pilot driver accepts. The exact text and its version are stored with the acceptance, so changing the
// wording later never rewrites what someone agreed to.
export const PILOT_CONSENT_VERSION = "2026-12-v2";
export const PILOT_CONSENT_TEXT =
  "I understand the pilot records my loads, BOLs and hours in the app. Only the pilot organizer sees my individual data. Anything shared with the company is combined and anonymized unless I agree otherwise. Pilot participants keep permanent access to the app, whatever company they work for.";

// The consent shown next to "Email me my sign-in code" on the petition page. Same meaning as the version above
// (what the app records, who sees it, how it is shared) without the promise of permanent access, which the current
// proposal does not make (10.2: free for the pilot; afterward drivers may buy it or the Company may license it).
export const PILOT_APP_CONSENT_VERSION = "2026-12-v3";
export const PILOT_APP_CONSENT_TEXT =
  "I understand the pilot records my loads, BOLs and hours in the app. Only the pilot organizer sees my individual data. Anything shared with the company is combined and anonymized unless I agree otherwise. Using the app is optional and free for pilot drivers.";
