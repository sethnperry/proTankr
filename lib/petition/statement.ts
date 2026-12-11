// lib/petition/statement.ts
// The statement a driver signs. The exact text and its version are stored with each signature, so changing the wording
// later never rewrites what someone signed.
export const PETITION_VERSION = "2026-12-v3";
export const PETITION_COMPANY = "Gemini Motor Transport";
export const PETITION_TITLE = "Driver-Driven Performance Initiative";
export const PETITION_STATEMENT =
  "I have read and agree with the terms of this petition, including the Driver Payload Pilot Proposal.";
// Shown above the Sign button. The petition may reach the signer's company, so say so plainly before they sign.
// Wording to be checked by counsel before wide use (especially the protected-activity sentence).
export const PETITION_NOTICE =
  "Signing is voluntary. The Company and other signers can see names. Your name, shift, email and signature are recorded with this petition, and your email is used only to send you updates on this initiative. Acting together with coworkers on pay and hours is protected for most private-sector employees, union or not. Only sign if you are comfortable with that.";

// Where the flyer lives and what we ask signers to send along to other Gemini drivers.
export const FLYER_URL = "https://protankr.com/flyer";
export const PETITION_URL = "https://protankr.com/pilot";
export const FLYER_SHARE_TEXT = "Gemini drivers: have a look at the Driver-Driven Performance Initiative flyer and sign if you agree.";

// Shown on the confirmation page next to the app link.
export const PRACTICE_ONLY_NOTE =
  "Practice only. Do not load for maximum payload until the Company has signed and the pilot has started. We will email the start date.";
