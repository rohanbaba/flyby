// Makes the pictures for the App Store and Google Play from the real app, with
// the made-up sample flights. Run `npm run build:web` first, then
//   node app/store/build.mjs
// They are saved in output/store/.
import { execFileSync } from 'node:child_process';
import { mkdir, rename } from 'node:fs/promises';
import { chromium } from 'playwright';
import { APP_ICON, COLORS } from '../../src/brand.js';
import { logoSvg } from '../../src/scenes/brand.js';
import { serve } from '../../test/browser/serve.js';

const out = new URL('../../output/store/', import.meta.url);
const page_ = COLORS.dark.page;
const LONG = '0.463'; // the middle of a long flight

// The text over each screen, and how to get the app there.
const SCREENS = [
  { name: '1-film', title: 'Your flights,<br>as a film', look: 'daylight', at: LONG },
  { name: '2-looks', title: 'Earth, terrain<br>or neon', look: 'hologram', at: LONG, tab: 'look' },
  { name: '3-flights', title: 'Add a trip<br>in seconds', look: 'daylight', at: LONG, tab: 'flights' },
  { name: '4-follow', title: 'Fly along<br>with the plane', look: 'terrain', at: '0.3', tab: 'motion', camera: 'follow' },
  { name: '5-share', title: 'Sized for Reels<br>and Stories', look: 'earth', at: '0.655', tab: 'size' },
  { name: '6-private', title: 'Everything stays<br>on your phone', look: 'daylight', at: LONG, settings: true },
];
const STORES = {
  iphone: { width: 1206, height: 2622, phone: { width: 402, height: 860 }, cover: 0.84 },
  android: { width: 1080, height: 1920, phone: { width: 400, height: 760 }, cover: 0.76 },
};

const site = await serve();
const browser = await chromium.launch({ args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });

async function capture(phone) {
  const context = await browser.newContext({ viewport: phone, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto(`${site.url}privacy.html`);
  await page.evaluate(() => localStorage.setItem('flyby.welcomed', '1'));
  await page.goto(site.url);
  await page.waitForSelector('body.loaded', { timeout: 40000 });
  await page.setInputFiles('#fileInput', new URL('../../data/sample/sample-flights.csv', import.meta.url).pathname);
  await page.waitForFunction(() => document.querySelectorAll('#mineList .flight').length > 3);
  const press = (id, v) => page.evaluate(([i, x]) => document.querySelector(`#${i} button[data-v="${x}"]`).click(), [id, v]);
  const shots = {};
  for (const s of SCREENS) {
    await press('look', s.look);
    await press('camera', s.camera ?? 'route');
    if (s.tab) await page.tap(`#tabs [data-tab=${s.tab}]`);
    if (s.settings) await page.tap('#settingsBtn');
    await page.waitForTimeout(2500);
    await page.evaluate((at) => {
      const bar = document.querySelector('#scrub');
      bar.value = at * bar.max;
      bar.dispatchEvent(new Event('input', { bubbles: true }));
    }, s.at);
    await page.waitForTimeout(900);
    shots[s.name] = (await page.screenshot()).toString('base64');
    if (s.tab) await page.tap('#sheetDone');
    if (s.settings) await page.tap('#settingsClose');
    await page.waitForTimeout(700);
  }
  await context.close();
  return shots;
}

const canvas = await (await browser.newContext()).newPage();
async function draw(file, width, height, body, { clear = false } = {}) {
  await canvas.setViewportSize({ width, height });
  await canvas.goto(`${site.url}privacy.html`); // for the fonts
  await canvas.setContent(`<link rel="stylesheet" href="${site.url}style.css"><style>
    html, body { margin: 0; padding: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: ${clear ? 'transparent' : page_.bg}; }
    .art { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 0, ${APP_ICON.inner}, ${page_.bg} 65%); color: ${page_.text}; text-align: center; font-family: Grotesk; font-weight: 700; }
  </style><div class="art">${body}</div>`, { waitUntil: 'load' });
  await canvas.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  await canvas.screenshot({ path: new URL(file, out).pathname, omitBackground: clear });
}

const all = Object.fromEntries(await Promise.all(Object.entries(STORES).map(async ([store, { phone }]) => [store, await capture(phone)])));
for (const [store, { width, height, cover }] of Object.entries(STORES)) {
  await mkdir(new URL(`${store}/`, out), { recursive: true });
  const w = width * cover;
  const top = height * 0.17;
  for (const s of SCREENS) {
    await draw(`${store}/${s.name}.png`, width, height, `
      <h1 style="margin:0;position:absolute;left:0;right:0;top:0;height:${top}px;display:grid;place-content:center;font-size:${width * 0.088}px;line-height:1.1;letter-spacing:-.02em">${s.title}</h1>
      <img src="data:image/png;base64,${all[store][s.name]}" style="position:absolute;left:${(width - w) / 2}px;top:${top}px;width:${w}px;border-radius:${w * 0.09}px;outline:${w * 0.012}px solid #2b3e50;box-shadow:0 ${w * 0.04}px ${w * 0.12}px #0009">`);
  }
}

// Google Play: the banner above the listing, and the icon (Google rounds it).
await draw('android/banner.png', 1024, 500, `
  <div style="position:absolute;left:64px;top:128px;width:480px;text-align:left">
    <div style="height:112px">${logoSvg('full').replace(/width="\d+" height="\d+"/, 'style="height:100%;display:block;margin-left:0"')}</div>
    <p style="font-size:38px;line-height:1.15;margin:28px 0 0">Your flights,<br>as a film</p></div>
  <img src="data:image/png;base64,${all.android['1-film']}" style="position:absolute;right:84px;top:44px;width:300px;border-radius:28px;outline:4px solid #2b3e50;transform:rotate(5deg)">`);
await draw('android/icon.png', 512, 512, `<div style="position:absolute;inset:0;display:grid;place-items:center;background:radial-gradient(circle at 50% 38%, ${APP_ICON.inner}, ${APP_ICON.outer} 70%)"><div style="height:62%">${logoSvg('icon').replace(/width="\d+" height="\d+"/, 'style="height:100%;display:block"')}</div></div>`, { clear: true });
// Google asks for a 32-bit picture.
const icon = new URL('android/icon.png', out).pathname;
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', icon, '-pix_fmt', 'rgba', `${icon}.new.png`]);
await rename(`${icon}.new.png`, icon);
await browser.close();
await site.close();
console.log('saved in output/store/');
