// The whole Flyby brand in one place: logo shapes, logo colors, and the colors
// of the website and the phone app. To change the brand, edit this file and run
//   npm run brand
// which redraws the app icon and splash screens, updates the phone projects,
// saves the logo files in assets/brand/, and rebuilds the website.

export const COLORS = {
  dark: {
    // One color per logo part named in LOGO below. The sea is brighter on
    // dark, where navy would disappear.
    logo: { wing: '#ffffff', sky: '#10d5ae', land: '#17689c', text: '#ffffff' },
    page: {
      bg: '#0b1420', // page, splash screen
      panel: '#121e2c', // cards and fields
      line: '#223345', // borders
      dash: '#34495f', // the dashed import box
      text: '#e8f0f2',
      dim: '#8fa0b0', // quieter text
      accent: '#10d5ae', // links and selected things
      btn: '#10d5ae', // main buttons
      lift: 'rgba(16,213,174,.26)', // the soft light around the video
      'on-btn': '#06231f', // text on main buttons
    },
  },
  light: {
    logo: { wing: '#ffffff', sky: '#10d5ae', land: '#0d3e63', text: '#0f3e63' },
    page: {
      bg: '#f3faf6',
      panel: '#ffffff',
      line: '#d3e3dc',
      dash: '#9fbdb1',
      text: '#0d2436',
      dim: '#566b78',
      accent: '#0b7566',
      btn: '#10d5ae',
      lift: 'rgba(6,40,52,.3)', // a shadow, on a light page
      'on-btn': '#06231f',
    },
  },
};

// The app icon (scripts/app-icon.mjs): what you see through the logo's window.
// Colors run from top to bottom, as [how far down, color]. The shapes are the
// logo's wing and horizon, drawn on past the window's edge: when the logo
// changes, change them too.
export const APP_ICON = {
  sky: [[0, '#0bb39a'], [0.45, '#3fe0be'], [0.62, '#a6f6e2']],
  sea: [[0.55, '#1b6fa3'], [1, '#0b3558']],
  wing: [[0.52, '#ffffff'], [0.84, '#d9e6eb']],
  shade: '#06283a', // under the wing
  wingShape: 'M-300 622 Q-60 545 140 486 Q318 431 510 386 L554 325 Q559 319 576 319 L549 383 Q542 398 521 407 L379 477 L425 490 Q433 492 430 499 Q431 504 428 505 Q388 516 324 515 Q317 515 312 516 Q299 518 251 550 Q283 554 311 563 Q321 566 320 571 L320 577 Q321 583 316 584 Q273 600 195 602 L-300 640Z',
  seaShape: 'M-600 640 L200 530 Q300 500 430 500 Q520 508 900 555 L1300 604 V1300 H-600Z',
};

const WINDOW = 'M140 486 C140 435 138 368 144 333 C159 220 246 166 376 166 C511 166 591 220 600 351 L598 519 C595 672 527 746 379 746 C264 747 195 717 161 630 C144 590 140 543 140 486Z';
const Y = 'M952 391 Q945 370 968 370 H1008 Q1025 370 1031 389 L1072 499 L1113 387 Q1119 370 1135 370 H1162 Q1184 370 1176 391 L1085 621 Q1053 705 976 705 H965 Q945 705 945 685 V651 Q945 631 966 631 H980 Q1015 631 1027 598 L1029 594Z';

// Drawn from back to front. Each layer is filled with the logo color of its
// part. Boxes are [x, y, w, h].
export const LOGO = {
  icon: [
    { part: 'wing', d: WINDOW },
    { part: 'sky', d: 'M140 486 C140 435 138 368 144 333 C159 220 246 166 376 166 C511 166 591 220 600 351 L598 520 L430 500 Q433 492 425 490 L379 477 L521 407 Q542 398 549 383 L576 319 Q559 319 554 325 L510 386 Q318 431 140 486Z' },
    { part: 'land', d: 'M161 630 Q174 616 185 604 Q189 602 195 602 Q273 600 316 584 Q321 583 320 577 L320 571 Q321 566 311 563 Q283 554 251 550 Q299 518 312 516 Q317 515 324 515 Q388 516 428 505 Q431 504 430 499 Q517 508 598 519 C595 672 527 746 379 746 C264 747 195 717 161 630Z' },
  ],
  iconBox: [130, 156, 480, 600],
  // The name, as shapes, in the `text` color.
  name: `<path d="M656 393 Q656 371 677 371 H694 V356 Q694 288 772 288 Q795 288 813 295 Q825 300 822 315 L818 339 Q815 350 801 347 Q794 345 785 345 Q763 345 763 369 V371 H802 Q821 371 821 390 V409 Q821 428 803 428 H763 V579 Q763 600 742 600 H715 Q694 600 694 579 V428 H677 Q656 428 656 409Z"/><g transform="translate(-32)"><path fill-rule="evenodd" d="M873 311 Q873 289 895 289 H921 Q943 289 943 311 V579 Q943 600 921 600 H894 Q872 600 872 578Z M1186 310 Q1186 289 1206 289 H1234 Q1255 289 1255 310 V389 C1272 375 1290 366 1317 366 C1373 366 1415 410 1415 481 C1415 552 1380 603 1319 603 C1290 603 1268 592 1251 576 Q1250 600 1230 600 H1206 Q1186 600 1186 579Z M1252 483 C1252 448 1270 431 1298 431 C1328 431 1346 451 1346 484 C1346 517 1327 537 1298 537 C1270 537 1252 516 1252 483Z"/><path d="${Y}"/><path transform="translate(453)" d="${Y}"/></g>`,
  nameEnd: 1615, // its right edge
  gap: 30, // extra room between the icon and the name
};
