// lib/petition/statement.ts
// The statement a driver signs. The exact text and its version are stored with each signature, so changing the wording
// later never rewrites what someone signed.
export const PETITION_VERSION = "2026-12-v1";
export const PETITION_TITLE = "Driver Petition";
export const PETITION_STATEMENT =
  "I am a tank truck driver. I support a $6 per hour raise for drivers, and I ask my company to adopt it.";
// Shown above the Sign button. The petition may reach the signer's company, so say so plainly before they sign.
// Wording to be checked by counsel before wide use.
export const PETITION_NOTICE =
  "Your name, email and signature are recorded with this petition. The petition may be shown to your company, so your company may see that you took part. Only sign if you are comfortable with that.";
