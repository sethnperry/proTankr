// lib/pilot/onboardEmail.ts
// The pilot sign-in email and the small pure rules around it. No imports, so it can be tested on its own.

export const CODE_RESEND_MS = 60_000;

/** "12345678" -> "1234 5678". Any length: the OTP length is a project setting. */
export function groupCode(code: string): string {
  const c = code.trim();
  if (!c) return "";
  const half = Math.ceil(c.length / 2);
  return `${c.slice(0, half)} ${c.slice(half)}`.trim();
}

/** True when a code went out too recently to send another. */
export function codeThrottled(lastSentIso: string | null | undefined, nowMs: number): boolean {
  if (!lastSentIso) return false;
  const t = Date.parse(lastSentIso);
  return Number.isFinite(t) && nowMs - t < CODE_RESEND_MS;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const PRACTICE_LINE =
  "Practice only. Do not load for maximum payload until the Company has signed and the pilot has started. We will email the start date.";

export function buildPilotEmail(o: { code: string; confirmUrl: string; installUrl: string; loginUrl: string }): { subject: string; html: string; text: string } {
  const code = groupCode(o.code);
  const subject = "Your ProTankr sign-in code";
  const text = [
    "Welcome to the ProTankr driver pilot.",
    "",
    `1. Add ProTankr to your phone: ${o.installUrl}`,
    code ? `2. Sign in with this code: ${code} (it expires in 1 hour)` : "2. Sign in from the app.",
    "3. Set up your truck and get familiar with the app.",
    "",
    PRACTICE_LINE,
    "",
    `If the code expires, request a new one on the sign-in page: ${o.loginUrl}`,
    `Or open ProTankr in your browser: ${o.confirmUrl}`,
    "",
    "If you did not expect this, you can ignore it.",
  ].join("\n");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111111;">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:28px 16px;background:#ffffff;"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
  <tr><td style="padding:0 0 20px;border-bottom:1px solid #e5e5e5;"><div style="font-size:24px;font-weight:900;letter-spacing:-0.5px;">ProTankr</div><div style="font-size:12px;color:#777;margin-top:2px;">Driver pilot</div></td></tr>
  <tr><td style="padding:24px 0 8px;">
    <table cellpadding="0" cellspacing="0" width="100%"><tr><td style="background:#111111;text-align:center;">
      <a href="${esc(o.installUrl)}" style="display:block;padding:17px 24px;font-size:16px;font-weight:800;color:#ffffff;text-decoration:none;">Add ProTankr to my phone &#8594;</a>
    </td></tr></table>
  </td></tr>
  ${code ? `<tr><td style="padding:22px 0 4px;">
    <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#999;margin-bottom:8px;">Your sign-in code</div>
    <div style="font-size:40px;font-weight:900;letter-spacing:6px;color:#111;">${esc(code)}</div>
    <p style="margin:6px 0 0;font-size:12px;color:#888;">Enter it in the app to sign in. It expires in 1 hour. If it expires, request a new one from the <a href="${esc(o.loginUrl)}" style="color:#555;">sign-in page</a>.</p>
  </td></tr>` : ""}
  <tr><td style="padding:20px 0 4px;font-size:14px;line-height:1.55;color:#333;">
    Open ProTankr from your home screen, sign in with your email and the code, then set up your truck and get familiar with the app.
  </td></tr>
  <tr><td style="padding:12px 0 4px;"><div style="border:1px solid #f0c36d;background:#fff8e6;padding:12px 14px;font-size:14px;line-height:1.5;color:#7a5200;"><b>Practice only.</b> Do not load for maximum payload until the Company has signed and the pilot has started. We will email the start date.</div></td></tr>
  <tr><td style="padding:20px 0 0;border-top:1px solid #e5e5e5;margin-top:16px;">
    <p style="margin:0;font-size:11px;color:#aaa;line-height:1.6;">In a hurry? <a href="${esc(o.confirmUrl)}" style="color:#888;">Open ProTankr in your browser</a>. If you did not expect this, you can ignore it.</p>
  </td></tr>
</table></td></tr></table></body></html>`;
  return { subject, html, text };
}
