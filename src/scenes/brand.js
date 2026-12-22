// Draws the Flyby logo from src/brand.js as plain SVG, so it can go on the
// video canvas and in the web app without loading files.
import { COLORS, LOGO } from '../brand.js';

export const LOGO_COLORS = { dark: COLORS.dark.logo, light: COLORS.light.logo };

const [X, Y, W, H] = LOGO.iconBox;
// Tight box around the artwork.
const BOX = { full: [X, Y, LOGO.nameEnd + LOGO.gap - X, H], icon: LOGO.iconBox };

// kind: 'full' (icon + name) or 'icon'. colors: one of LOGO_COLORS.
export function logoSvg(kind = 'full', colors = LOGO_COLORS.dark) {
  const [x, y, w, h] = BOX[kind];
  const scale = 1600 / w;
  const layer = ({ part, d }) => `<path style="fill:${colors[part]}" d="${d}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" role="img" aria-label="Flyby">`
    + LOGO.icon.map(layer).join('')
    + (kind === 'full' ? `<g style="fill:${colors.text}" transform="translate(${LOGO.gap})">${LOGO.name}</g>` : '')
    + '</svg>';
}

// The logo for a web page, which follows the page's dark or light colors.
export const pageLogo = () => logoSvg('full', Object.fromEntries(Object.keys(LOGO_COLORS.dark).map((p) => [p, `var(--logo-${p})`])));

// The page colors as CSS variables. They follow the device, unless the page
// has data-theme set to light or dark.
export function brandCss() {
  const vars = ({ page, logo }) => [...Object.entries(page), ...Object.entries(logo).map(([k, v]) => [`logo-${k}`, v])].map(([k, v]) => `--${k}: ${v};`).join(' ');
  return `:root { color-scheme: dark; ${vars(COLORS.dark)} }
@media (prefers-color-scheme: light) { :root:not([data-theme=dark]) { color-scheme: light; ${vars(COLORS.light)} } }
:root[data-theme=light] { color-scheme: light; ${vars(COLORS.light)} }`;
}

export const LOGO_ASPECT = { full: BOX.full[2] / BOX.full[3], icon: BOX.icon[2] / BOX.icon[3] };

// Browser only: the logo as an <img> ready to draw on a canvas.
export async function loadLogoImage(theme = 'dark', kind = 'full') {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg(kind, LOGO_COLORS[theme] || LOGO_COLORS.dark))}`;
  await img.decode();
  return img;
}
