// Light or dark page. The video has its own setting, under Look.
import { COLORS } from '../src/brand.js';
import { reveal } from './motion.js';
import * as platform from './platform.js';
import * as store from './store.js';

const root = document.documentElement;
const light = matchMedia('(prefers-color-scheme: light)');
const device = () => (light.matches ? 'light' : 'dark');
export const pageTheme = () => root.dataset.theme || device();

// 'auto' follows the device.
export const themeChoice = () => root.dataset.theme || 'auto';

function show() {
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = COLORS[root.dataset.theme || (m.media.includes('light') ? 'light' : 'dark')].page.bg;
  platform.barsFor?.(pageTheme());
}

// from: the button that was tapped, where the change spreads out from.
export function chooseTheme(choice, from, then = () => {}) {
  reveal(() => {
    if (choice === 'auto') delete root.dataset.theme;
    else root.dataset.theme = choice;
    store.saveTheme(choice === 'auto' ? null : choice);
    show();
    then();
  }, from);
}

export function setupTheme() {
  light.addEventListener('change', show);
  show();
}
