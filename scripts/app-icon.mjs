// The app icon: the view from the window seat, over the wing of the logo.
// Colors and shapes: APP_ICON in src/brand.js.
import { APP_ICON } from '../src/brand.js';

const PLACE = 'translate(-434.8 -533.5) scale(2.3)'; // the wing tip well inside the corner

// zoom: less than 1 leaves room around the picture, for icons whose edges get
// trimmed. It is a square that fills its box; round cuts it to a circle.
export function appIconSvg({ zoom = 1, round = false } = {}) {
  const { sky, sea, wing, shade, wingShape, seaShape } = APP_ICON;
  const fill = (id, colors) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1024">${colors.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const cut = (id, d) => `<clipPath id="${id}"><path transform="${PLACE}" d="${d}"/></clipPath>`;
  const all = 'x="-1024" y="-1024" width="3072" height="3072"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" style="display:block;width:100%;height:100%${round ? ';border-radius:50%' : ''}">
<defs>${fill('sky', sky)}${fill('sea', sea)}${fill('wing', wing)}${cut('seaCut', seaShape)}${cut('wingCut', wingShape)}<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter></defs>
<g transform="translate(${512 * (1 - zoom)} ${512 * (1 - zoom)}) scale(${zoom})">
<rect ${all} fill="url(#sky)"/>
<rect ${all} fill="url(#sea)" clip-path="url(#seaCut)"/>
<path transform="${PLACE} translate(0 14)" d="${wingShape}" fill="${shade}" opacity=".22" filter="url(#soft)"/>
<rect ${all} fill="url(#wing)" clip-path="url(#wingCut)"/>
</g></svg>`;
}
