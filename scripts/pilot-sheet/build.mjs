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

import { readFileSync } from "node:fs";
const LOGO_PATH = "m -50.568768,-33.479618 c -0.379508,0 -0.747403,0.04834 -1.09766,0.139414 -0.241358,0.06276 -0.287389,0.279561 -0.110962,0.455988 l 2.762871,2.762871 a 1.1791924,1.1791924 22.5 0 0 0.833814,0.345377 h 4.240473 3.803385 4.844666 c 0.320197,0 0.577742,0.257545 0.577742,0.577742 0,0.320197 -0.257545,0.578259 -0.577742,0.578259 h -4.844666 -3.259536 a 0.54384869,0.54384869 135 0 0 -0.543849,0.543849 v 3.02906 0.19637 10.722212 a 0.21369808,0.21369808 22.501943 0 0 0.364795,0.151117 l 3.05794,-3.057525 a 1.2994077,1.2994077 112.50194 0 0 0.38065,-0.918882 v -3.289907 -3.607015 h 4.877222 c 2.390258,0 4.314982,-1.924207 4.314982,-4.314465 0,-2.390258 -1.924724,-4.314465 -4.314982,-4.314465 h -4.877222 -3.803385 z";
const font = (w) => `@font-face { font-family: "Outfit"; font-weight: ${w}; src: url(data:font/ttf;base64,${readFileSync(new URL(`./fonts/Outfit-${w}.ttf`, import.meta.url)).toString("base64")}) format("truetype"); }`;
const PHONE = "(239) 233-9889", NAME = "Seth Perry";

// Look: the website's. White page, black type, gray, rounded cards; the highlighted card is the site's diagonal gray
// stripes with a dashed outline. Black is used for type and the QR only.
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${[500, 600, 700, 800, 900].map(font).join("\n")}
@page { size: 8.5in 11in; margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0 }
html, body { width: 8.5in; height: 11in }
body { font-family: Outfit, "Helvetica Neue", Arial, sans-serif; color: #111; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: .5in .6in .45in; display: flex; flex-direction: column }
.brand { display: flex; align-items: center; gap: 12px }
.brand svg { width: 52px; height: 49px }
.wordmark { font-weight: 800; font-size: 24pt; letter-spacing: .02em }
.tag { margin-left: auto; font-size: 10pt; font-weight: 700; letter-spacing: .22em; color: #777; text-transform: uppercase }
h1 { font-size: 36pt; line-height: 1.02; font-weight: 900; letter-spacing: -.015em; margin-top: .24in; text-transform: uppercase }
.sub { font-size: 15pt; margin-top: .12in; color: #555; font-weight: 500 }
.lead { font-size: 12.4pt; line-height: 1.38; font-weight: 500; margin-top: .16in; color: #222 }
.lead b { font-weight: 800; color: #111 }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: .12in; margin-top: .16in }
.tile { border: 1px solid #cfcfcf; border-radius: 16px; padding: .15in .18in; background: #fff }
.tile.hot { background: repeating-linear-gradient(135deg, #f2f2f2, #f2f2f2 10px, #e9e9e9 10px, #e9e9e9 20px); border: 1px dashed rgba(0,0,0,.35) }
.tile h3 { font-size: 14pt; font-weight: 900; text-transform: uppercase; letter-spacing: .01em; line-height: 1.1 }
.tile p { font-size: 10.3pt; line-height: 1.32; margin-top: .05in; font-weight: 500; color: #333 }
.label { font-size: 9.5pt; font-weight: 800; letter-spacing: .22em; text-transform: uppercase; color: #777; margin-top: .18in }
.steps { display: flex; gap: .14in; margin-top: .12in }
.step { flex: 1; display: flex; gap: .1in; align-items: flex-start }
.num { flex: none; width: .34in; height: .34in; border-radius: 50%; border: 1px solid #bdbdbd; background: #f2f2f2; font-weight: 800; font-size: 13pt; display: grid; place-items: center }
.step p { font-size: 11pt; line-height: 1.28; font-weight: 600 }
.ask { margin-top: .06in; font-size: 10.6pt; line-height: 1.4; color: #333 }
.foot { margin-top: auto; border-top: 2px solid #e2e2e2; padding-top: .22in; display: flex; align-items: center; gap: .3in }
.qr { flex: none; width: 1.6in; height: 1.6in; border: 1px solid #d4d4d4; padding: .07in; border-radius: 10px }
.qr svg { width: 100%; height: 100% }
.scan { font-size: 11pt; font-weight: 800; letter-spacing: .2em; color: #777; text-transform: uppercase }
.url { font-size: 20pt; font-weight: 800; margin-top: .02in }
.who { margin-top: .12in; padding-top: .1in; border-top: 1px solid #e2e2e2 }
.who .q { font-size: 12pt; font-weight: 700; color: #555 }
.who .name { font-size: 22pt; font-weight: 900; line-height: 1.05; margin-top: .02in }
.who .phone { font-size: 30pt; font-weight: 900; line-height: 1.05; letter-spacing: .01em }
.fine { font-size: 8.5pt; color: #888; margin-top: .1in; line-height: 1.35 }
</style></head><body>
<div class="brand">
  <svg viewBox="-53.56 -35.05 24.29 22.70"><path d="${LOGO_PATH}" fill="#111111"/></svg>
  <span class="wordmark">PROTANKR</span>
  <span class="tag">Driver pilot</span>
</div>
<h1>Know what you weigh before you ever leave the terminal.</h1>
<div class="sub">A one month pilot, run by drivers, for drivers.</div>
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
<div class="foot">
  <div class="qr">${qr}</div>
  <div style="flex:1">
    <div class="scan">Scan to join</div>
    <div class="url">${URL_.replace(/^https?:\/\//, "")}</div>
    <div class="who">
      <div class="q">Questions? Call or text</div>
      <div class="name">${NAME}</div>
      <div class="phone">${PHONE}</div>
    </div>
  </div>
</div>
<div class="fine">Built by a driver at Gemini. The pilot organizer sees your pilot data; anything shared with the company is combined and anonymized.</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
const pdf = await page.pdf({ width: "8.5in", height: "11in", printBackground: true, preferCSSPageSize: true });
await browser.close();
writeFileSync(OUT, pdf);
console.log(`wrote ${OUT} (${pdf.length} bytes)`);
