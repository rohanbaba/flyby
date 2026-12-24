// Applies src/brand.js everywhere a file is needed: the logo files, and the
// phone app's icon, splash screens and native colors. Run with: npm run brand
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { APP_ICON, COLORS, LOGO } from '../src/brand.js';
import { LOGO_COLORS, logoSvg } from '../src/scenes/brand.js';
import { contrast } from '../src/scenes/looks.js';
import { appIconSvg } from './app-icon.mjs';

// Say so when a new color would be hard to read or see.
for (const [theme, { page, logo }] of Object.entries(COLORS)) {
  for (const [what, a, b, least] of [
    ['text on the page', page.text, page.bg, 4.5], ['text on cards', page.text, page.panel, 4.5],
    ['quiet text on cards', page.dim, page.panel, 4.5], ['links on cards', page.accent, page.panel, 4.5],
    ['text on buttons', page['on-btn'], page.btn, 4.5], ['the logo name on the page', logo.text, page.bg, 4.5],
  ]) {
    const c = contrast(a, b);
    if (c < least) console.warn(`Warning, ${theme}: ${what} is hard to see (contrast ${c.toFixed(1)}, should be ${least} or more)`);
  }
}

const files = new URL('../assets/brand/', import.meta.url);
await mkdir(files, { recursive: true });
for (const theme of ['dark', 'light']) await writeFile(new URL(`flyby-logo-${theme}.svg`, files), `${logoSvg('full', LOGO_COLORS[theme])}\n`);

const browser = await chromium.launch();
const page = await browser.newPage();
async function drawIcon(url, size, { zoom, round = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;height:100%;background:transparent}</style>${appIconSvg({ zoom, round })}`);
  await page.screenshot({ path: url.pathname, omitBackground: round });
}
await drawIcon(new URL('flyby-app-icon.png', files), 1024);
console.log('assets/brand: logo and icon files saved');
if (!existsSync(new URL('../app/capacitor.config.json', import.meta.url))) {
  await browser.close();
  process.exit();
}

// The phone projects' own copies of the background colors.
async function setColor(file, pattern, color) {
  const url = new URL(`../app/${file}`, import.meta.url);
  const text = await readFile(url, 'utf8');
  if (!pattern.test(text)) throw new Error(`No color to change in app/${file}`);
  await writeFile(url, text.replace(pattern, (all, before) => before + color));
}
const bg = COLORS.dark.page.bg;
await setColor('capacitor.config.json', /("backgroundColor": ")#\w+/, bg);
await setColor('android/app/src/main/res/values/styles.xml', /(windowSplashScreenBackground">)#\w+/, bg);
await setColor('android/app/src/main/res/values/ic_launcher_background.xml', /(ic_launcher_background">)#\w+/, APP_ICON.sky[1][1]);

const ios = new URL('../app/ios/App/App/Assets.xcassets/', import.meta.url);
const res = new URL('../app/android/app/src/main/res/', import.meta.url);
const svg = logoSvg('icon').replace(/width="\d+" height="\d+"/, 'style="height:100%;display:block"');

// k: how much of the picture's height the logo takes.
async function draw(url, size, k, fill) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}div{width:${size}px;height:${size}px;display:grid;place-items:center;background:${fill}}section{height:${size * k}px}</style><div><section>${svg}</section></div>`);
  await page.screenshot({ path: url.pathname });
}

await drawIcon(new URL('AppIcon.appiconset/AppIcon-512@2x.png', ios), 1024);
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await draw(new URL(`Splash.imageset/${f}`, ios), 2732, 0.09, bg);
}
for (const [name, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await drawIcon(new URL(`mipmap-${name}/ic_launcher.png`, res), 48 * scale);
  await drawIcon(new URL(`mipmap-${name}/ic_launcher_round.png`, res), 48 * scale, { zoom: 0.86, round: true });
  // Android trims the edges of this layer, and phones cut what is left to a circle.
  await drawIcon(new URL(`mipmap-${name}/ic_launcher_foreground.png`, res), 108 * scale, { zoom: 0.57 });
}
// One color, for phones that tint their icons to match the wallpaper. The wing
// is the gap between sky and land.
const [x, y, w, h] = LOGO.iconBox;
const k = (108 * 0.4) / h;
const shapes = LOGO.icon.filter((l) => l.part !== 'wing').map((l) => `        <path android:fillColor="#ffffff" android:pathData="${l.d}"/>`).join('\n');
await writeFile(new URL('drawable/ic_launcher_monochrome.xml', res), `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <group android:scaleX="${k}" android:scaleY="${k}" android:translateX="${54 - (x + w / 2) * k}" android:translateY="${54 - (y + h / 2) * k}">
${shapes}
    </group>
</vector>
`);
await browser.close();
console.log('app: icon, splash screens and colors updated');
