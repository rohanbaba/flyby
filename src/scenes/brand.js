// The Flyby logo, as plain SVG shapes so it can be drawn on the video canvas
// and in the web app without loading files. Colors follow the theme.

const ICON = {
  wing: 'M140 486 C140 435 138 368 144 333 C159 220 246 166 376 166 C511 166 591 220 600 351 L598 519 C595 672 527 746 379 746 C264 747 195 717 161 630 C144 590 140 543 140 486Z',
  sky: 'M140 486 C140 435 138 368 144 333 C159 220 246 166 376 166 C511 166 591 220 600 351 L598 520 L430 500 Q433 492 425 490 L379 477 L521 407 Q542 398 549 383 L576 319 Q559 319 554 325 L510 386 Q318 431 140 486Z',
  land: 'M161 630 Q174 616 185 604 Q189 602 195 602 Q273 600 316 584 Q321 583 320 577 L320 571 Q321 566 311 563 Q283 554 251 550 Q299 518 312 516 Q317 515 324 515 Q388 516 428 505 Q431 504 430 499 Q517 508 598 519 C595 672 527 746 379 746 C264 747 195 717 161 630Z',
};
const Y = 'M952 391 Q945 370 968 370 H1008 Q1025 370 1031 389 L1072 499 L1113 387 Q1119 370 1135 370 H1162 Q1184 370 1176 391 L1085 621 Q1053 705 976 705 H965 Q945 705 945 685 V651 Q945 631 966 631 H980 Q1015 631 1027 598 L1029 594Z';
const WORD = `<path d="M656 393 Q656 371 677 371 H694 V356 Q694 288 772 288 Q795 288 813 295 Q825 300 822 315 L818 339 Q815 350 801 347 Q794 345 785 345 Q763 345 763 369 V371 H802 Q821 371 821 390 V409 Q821 428 803 428 H763 V579 Q763 600 742 600 H715 Q694 600 694 579 V428 H677 Q656 428 656 409Z"/><g transform="translate(-32)"><path fill-rule="evenodd" d="M873 311 Q873 289 895 289 H921 Q943 289 943 311 V579 Q943 600 921 600 H894 Q872 600 872 578Z M1186 310 Q1186 289 1206 289 H1234 Q1255 289 1255 310 V389 C1272 375 1290 366 1317 366 C1373 366 1415 410 1415 481 C1415 552 1380 603 1319 603 C1290 603 1268 592 1251 576 Q1250 600 1230 600 H1206 Q1186 600 1186 579Z M1252 483 C1252 448 1270 431 1298 431 C1328 431 1346 451 1346 484 C1346 517 1327 537 1298 537 C1270 537 1252 516 1252 483Z"/><path d="${Y}"/><path transform="translate(453)" d="${Y}"/></g>`;

export const LOGO_COLORS = {
  // The sea is brighter on dark, where navy would disappear. On light, a thin
  // navy rim keeps the white wing inside the window.
  dark: { wing: '#FFFFFF', sky: '#10D5AE', land: '#17689C', text: '#FFFFFF', rim: 'none' },
  light: { wing: '#FFFFFF', sky: '#10D5AE', land: '#0D3E63', text: '#0F3E63', rim: '#0D3E63' },
};

const GAP = 30; // extra room between the window and the name

// Tight box around the artwork. Full logo is about 2.5 times wider than tall.
const BOX = { full: [130, 156, 1485 + GAP, 600], icon: [130, 156, 480, 600] };

// kind: 'full' (icon + name) or 'icon'. colors: one of LOGO_COLORS, or
// { text: 'currentColor' } style overrides for CSS.
export function logoSvg(kind = 'full', colors = LOGO_COLORS.dark) {
  const c = { ...LOGO_COLORS.dark, ...colors };
  const [x, y, w, h] = BOX[kind];
  const scale = 1600 / w;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" role="img" aria-label="Flyby">`
    + `<path fill="${c.wing}" d="${ICON.wing}"/><path fill="${c.sky}" d="${ICON.sky}"/><path class="land" fill="${c.land}" d="${ICON.land}"/>`
    + `<path class="rim" fill="none" stroke="${c.rim}" stroke-width="14" d="${ICON.wing}"/>`
    + (kind === 'full' ? `<g fill="${c.text}" transform="translate(${GAP})">${WORD}</g>` : '')
    + '</svg>';
}

export const LOGO_ASPECT = { full: BOX.full[2] / BOX.full[3], icon: BOX.icon[2] / BOX.icon[3] };

// Browser only: the logo as an <img> ready to draw on a canvas.
export async function loadLogoImage(theme = 'dark', kind = 'full') {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg(kind, LOGO_COLORS[theme] || LOGO_COLORS.dark))}`;
  await img.decode();
  return img;
}
