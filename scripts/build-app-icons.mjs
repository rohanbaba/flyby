// Draws the phone app's icon and splash screens from the Flyby logo.
import { chromium } from 'playwright';
import { logoSvg } from '../src/scenes/brand.js';

const ios = new URL('../app/ios/App/App/Assets.xcassets/', import.meta.url);
const res = new URL('../app/android/app/src/main/res/', import.meta.url);
const browser = await chromium.launch();
const page = await browser.newPage();
const svg = logoSvg('icon').replace(/width="\d+" height="\d+"/, 'style="height:100%;display:block"');

// k: how much of the picture's height the logo takes.
async function draw(url, size, k, { bg = 'radial-gradient(circle at 50% 38%, #1b3563, #0b1730 70%)', round = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}div{width:${size}px;height:${size}px;display:grid;place-items:center;background:${bg};${round ? 'border-radius:50%' : ''}}section{height:${size * k}px}</style><div><section>${svg}</section></div>`);
  await page.screenshot({ path: url.pathname, omitBackground: bg === 'none' || round });
}

await draw(new URL('AppIcon.appiconset/AppIcon-512@2x.png', ios), 1024, 0.62);
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await draw(new URL(`Splash.imageset/${f}`, ios), 2732, 0.09, { bg: '#05070d' });
}
for (const [name, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await draw(new URL(`mipmap-${name}/ic_launcher.png`, res), 48 * scale, 0.62);
  await draw(new URL(`mipmap-${name}/ic_launcher_round.png`, res), 48 * scale, 0.58, { round: true });
  // Android trims the edges of this layer, so the logo sits well inside.
  await draw(new URL(`mipmap-${name}/ic_launcher_foreground.png`, res), 108 * scale, 0.4, { bg: 'none' });
}
await browser.close();
console.log('icons drawn');
