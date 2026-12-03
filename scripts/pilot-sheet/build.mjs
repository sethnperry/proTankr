// scripts/pilot-sheet/build.mjs
//
// Builds the printable driver-pilot sell sheet (US Letter, one page) with a QR code to the intake page.
//   node scripts/pilot-sheet/build.mjs [--url https://protankr.com/pilot] [--out public/pilot-sell-sheet.pdf]
// Needs `playwright` (Chromium; run with NODE_PATH=$(npm root -g) if it is installed globally) and `qrcode` (in package.json). Re-run after editing the copy below.

import { createRequire } from "node:module";
// Playwright is installed globally here (NODE_PATH=$(npm root -g)); `require` honors NODE_PATH, ESM imports do not.
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const QRCode = require("qrcode");
import { writeFileSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const URL_ = arg("--url", "https://protankr.com/pilot");
const OUT = arg("--out", "public/pilot-sell-sheet.pdf");
const qr = await QRCode.toString(URL_, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } });

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: 8.5in 11in; margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0 }
html, body { width: 8.5in; height: 11in }
body { font-family: "Inter Display", Inter, "Helvetica Neue", Arial, sans-serif; color: #111; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact }
.hero { background: #111; color: #fff; padding: 0.45in 0.6in 0.4in; height: 3.0in; position: relative; overflow: hidden }
.hero:after { content: ""; position: absolute; right: -1.15in; top: -0.9in; width: 3.1in; height: 3.1in; border: 0.15in solid #facc15; border-radius: 50%; opacity: .95 }
.tag { font-size: 11pt; font-weight: 800; letter-spacing: .28em; color: #facc15 }
h1 { font-size: 36pt; line-height: 1.02; font-weight: 900; letter-spacing: -.01em; margin-top: .18in; max-width: 5.9in; text-transform: uppercase }
h1 em { font-style: normal; color: #facc15 }
.sub { font-size: 14pt; margin-top: .16in; color: #d4d4d8; font-weight: 500; max-width: 5.6in; line-height: 1.3 }
.body { padding: 0.24in 0.6in 0 }
.lead { font-size: 13.2pt; line-height: 1.38; font-weight: 500; max-width: 7.2in }
.lead b { font-weight: 800 }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: .12in; margin-top: .2in }
.tile { border: 2.5px solid #111; padding: .15in .17in; }
.tile.hot { background: #facc15 }
.tile h3 { font-size: 13.5pt; font-weight: 900; text-transform: uppercase; letter-spacing: .01em; line-height: 1.1 }
.tile p { font-size: 10.8pt; line-height: 1.3; margin-top: .04in; font-weight: 500 }
.steps { display: flex; gap: .14in; margin-top: .14in }
.step { flex: 1; display: flex; gap: .1in; align-items: flex-start }
.num { flex: none; width: .34in; height: .34in; border-radius: 50%; background: #111; color: #facc15; font-weight: 900; font-size: 14pt; display: grid; place-items: center }
.step p { font-size: 10.8pt; line-height: 1.28; font-weight: 600 }
.label { font-size: 9.5pt; font-weight: 800; letter-spacing: .22em; text-transform: uppercase; color: #666; margin-top: .22in }
.ask { margin-top: .08in; font-size: 11pt; line-height: 1.36; color: #222; max-width: 7.2in }
.foot { position: absolute; left: 0; right: 0; bottom: 0; background: #111; color: #fff; padding: .2in .6in; display: flex; align-items: center; gap: .3in; height: 1.95in }
.qr { flex: none; background: #fff; padding: .08in; width: 1.6in; height: 1.6in }
.qr svg { width: 100%; height: 100% }
.cta h2 { font-size: 24pt; font-weight: 900; text-transform: uppercase; line-height: 1; color: #facc15 }
.cta .url { font-size: 15pt; font-weight: 800; margin-top: .08in }
.cta p { font-size: 10pt; color: #a1a1aa; margin-top: .12in; line-height: 1.4; max-width: 4.2in }
</style></head><body>
<div class="hero">
  <div class="tag">PROTANKR · DRIVER PILOT</div>
  <h1>Know what you <em>weigh</em> before you ever leave the terminal.</h1>
  <div class="sub">A one month pilot, run by drivers, for drivers.</div>
</div>
<div class="body">
  <p class="lead">We built an app that tells us what we weigh before we leave the terminal. It has <b>virtually eliminated the worry about overweight tickets.</b> It also lets the company load more product and cuts the time lost to friction in the field. It benefits them. <b>So let's make it benefit us.</b></p>
  <div class="grid">
    <div class="tile hot"><h3>Permanent access</h3><p>Keep the app whatever company you work for. If you ever leave, you take your performance with you.</p></div>
    <div class="tile"><h3>Tickets covered</h3><p>If following the app gets you an overweight ticket during the pilot, the cost is fully reimbursed.</p></div>
    <div class="tile"><h3>A $6 raise, together</h3><p>We look at the results as a group and agree on the ask before anything goes to the company.</p></div>
    <div class="tile"><h3>One simple ask</h3><p>Use it on your loads, capture each BOL in the app, and start and end your shifts in it. That's the data.</p></div>
  </div>
  <div class="label">How it works</div>
  <div class="steps">
    <div class="step"><div class="num">1</div><p>Scan the code and fill out the short form.</p></div>
    <div class="step"><div class="num">2</div><p>I set you up personally and answer your questions.</p></div>
    <div class="step"><div class="num">3</div><p>Load for a month. We review the results together.</p></div>
  </div>
  <div class="label">The ask</div>
  <p class="ask">The company may say no, and if they do, we go back to business as usual. But even a private company has a duty to make informed, reasonably prudent decisions. When they look at the numbers, it's a bargain.</p>
</div>
<div class="foot">
  <div class="qr">${qr}</div>
  <div class="cta">
    <h2>Scan to join</h2>
    <div class="url">${URL_.replace(/^https?:\/\//, "")}</div>
    <p>Built by a driver at Gemini. The pilot organizer sees your pilot data; anything shared with the company is combined and anonymized.</p>
  </div>
</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
const pdf = await page.pdf({ width: "8.5in", height: "11in", printBackground: true, preferCSSPageSize: true });
await browser.close();
writeFileSync(OUT, pdf);
console.log(`wrote ${OUT} (${pdf.length} bytes)`);
