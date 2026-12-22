// Applies src/brand.js everywhere a file is needed: the logo files, and the
// phone app's icon, splash screens and native colors. Run with: npm run brand
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { APP_ICON, COLORS } from '../src/brand.js';
import { LOGO_COLORS, logoSvg } from '../src/scenes/brand.js';
import { contrast } from '../src/scenes/looks.js';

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
console.log('assets/brand: logo files saved');
if (!existsSync(new URL('../app/capacitor.config.json', import.meta.url))) process.exit();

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
await setColor('android/app/src/main/res/values/ic_launcher_background.xml', /(ic_launcher_background">)#\w+/, APP_ICON.outer);

const ios = new URL('../app/ios/App/App/Assets.xcassets/', import.meta.url);
const res = new URL('../app/android/app/src/main/res/', import.meta.url);
const browser = await chromium.launch();
const page = await browser.newPage();
const svg = logoSvg('icon').replace(/width="\d+" height="\d+"/, 'style="height:100%;display:block"');

// k: how much of the picture's height the logo takes.
async function draw(url, size, k, { bg: fill = `radial-gradient(circle at 50% 38%, ${APP_ICON.inner}, ${APP_ICON.outer} 70%)`, round = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}div{width:${size}px;height:${size}px;display:grid;place-items:center;background:${fill};${round ? 'border-radius:50%' : ''}}section{height:${size * k}px}</style><div><section>${svg}</section></div>`);
  await page.screenshot({ path: url.pathname, omitBackground: fill === 'none' || round });
}

await draw(new URL('AppIcon.appiconset/AppIcon-512@2x.png', ios), 1024, 0.62);
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await draw(new URL(`Splash.imageset/${f}`, ios), 2732, 0.09, { bg });
}
for (const [name, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await draw(new URL(`mipmap-${name}/ic_launcher.png`, res), 48 * scale, 0.62);
  await draw(new URL(`mipmap-${name}/ic_launcher_round.png`, res), 48 * scale, 0.58, { round: true });
  // Android trims the edges of this layer, so the logo sits well inside.
  await draw(new URL(`mipmap-${name}/ic_launcher_foreground.png`, res), 108 * scale, 0.4, { bg: 'none' });
}
await browser.close();
console.log('app: icon, splash screens and colors updated');
