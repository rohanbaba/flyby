// Looks: what kind of globe is drawn (LOOKS), and separately which colors
// the drawn ones use (PALETTES, --color). Add a view to LOOKS to make it
// available with --look <name>.
// On top of either, single colors can be changed one by one (COLOR_PARTS).
// Every palette has a dark theme (the base colors) and a light theme ('light'
// overrides). Light themes draw routes with normal blending and no bloom,
// since glow adds light and would vanish against a bright background.

const BASE = {
  // Stylized: dark globe drawn as glowing dots, neon arcs.
  neon: {
    globe: 'dots',
    background: '#010208',
    ocean: '#02050d',
    rim: '#1a4fb8',
    land: '#2c5fa8',
    atmosphere: '#1f5fd6',
    arcStart: '#00e5ff',
    arcEnd: '#ffffff',
    head: '#d8fbff',
    ring: '#00e5ff',
    accent: '#00e5ff',
    bloom: { strength: 1.0, radius: 0.5, threshold: 0.3 },
    light: {
      background: '#e3ecf8',
      ocean: '#fbfdff',
      rim: '#78a7f2',
      land: '#2a62bd',
      atmosphere: '#78a7f2',
      arcStart: '#3d8ef0',
      arcEnd: '#0b3a8c',
      head: '#1550a8',
      ring: '#1f6fe0',
      accent: '#1663d6',
    },
  },
  // Stylized, warm: same dotted globe in gold and amber.
  aurum: {
    globe: 'dots',
    background: '#07050a',
    ocean: '#07050a',
    rim: '#8a4a14',
    land: '#9c6a2e',
    atmosphere: '#d9782a',
    arcStart: '#ffb347',
    arcEnd: '#fff3d6',
    head: '#fff3d6',
    ring: '#ffb347',
    accent: '#ffb347',
    bloom: { strength: 0.95, radius: 0.5, threshold: 0.3 },
    light: {
      background: '#f3e8d8',
      ocean: '#fffbf4',
      rim: '#d9a35a',
      land: '#a8672a',
      atmosphere: '#e3b06e',
      arcStart: '#e08a2a',
      arcEnd: '#7a3a08',
      head: '#8a4510',
      ring: '#c9701c',
      accent: '#b45f12',
    },
  },
  // Realistic Earth: satellite imagery, city lights at night, clouds.
  earth: {
    globe: 'realistic',
    background: '#000000',
    atmosphere: '#4da6ff',
    arcStart: '#ffcf70',
    arcEnd: '#ffffff',
    head: '#fff6e0',
    ring: '#ffd27a',
    accent: '#ffcf70',
    bloom: { strength: 0.55, radius: 0.45, threshold: 0.8 },
    light: {
      background: '#e9f0f8',
      atmosphere: '#6fb3ff',
      arcStart: '#ffb02e',
      arcEnd: '#ff7a00',
      head: '#ff8a00',
      ring: '#ff8a00',
      accent: '#d26a00',
    },
  },
  // Northern lights: teal-green routes fading to violet.
  aurora: {
    globe: 'dots',
    background: '#02060a',
    ocean: '#03090d',
    rim: '#0f6e5a',
    land: '#1f8f72',
    atmosphere: '#19c39a',
    arcStart: '#3dffb5',
    arcEnd: '#c9a6ff',
    head: '#e9fff6',
    ring: '#3dffb5',
    accent: '#4dffc0',
    bloom: { strength: 1.0, radius: 0.55, threshold: 0.3 },
    light: {
      background: '#e3f3ed',
      ocean: '#fbfffd',
      rim: '#7fd6bd',
      land: '#1c8a6c',
      atmosphere: '#8fe0c8',
      arcStart: '#13b386',
      arcEnd: '#6a3fc7',
      head: '#0f6e55',
      ring: '#13a37b',
      accent: '#0e8f6a',
    },
  },
  // Dusk: magenta routes warming to amber.
  sunset: {
    globe: 'dots',
    background: '#0a0410',
    ocean: '#0d0614',
    rim: '#7a1f6e',
    land: '#a83a7d',
    atmosphere: '#ff4f8b',
    arcStart: '#ff5fa2',
    arcEnd: '#ffc46b',
    head: '#fff0e0',
    ring: '#ff7a59',
    accent: '#ff6f91',
    bloom: { strength: 1.05, radius: 0.55, threshold: 0.3 },
    light: {
      background: '#f9e9e4',
      ocean: '#fffaf7',
      rim: '#f2a7b8',
      land: '#c2457a',
      atmosphere: '#f7b2a6',
      arcStart: '#ff5c8a',
      arcEnd: '#e8701a',
      head: '#b8325f',
      ring: '#e8506f',
      accent: '#d23c6a',
    },
  },
  // Minimal: black and white, no color at all.
  mono: {
    globe: 'dots',
    background: '#050505',
    ocean: '#080808',
    rim: '#5a5a5a',
    land: '#8a8a8a',
    atmosphere: '#9a9a9a',
    arcStart: '#bdbdbd',
    arcEnd: '#ffffff',
    head: '#ffffff',
    ring: '#ffffff',
    accent: '#ffffff',
    bloom: { strength: 0.7, radius: 0.4, threshold: 0.45 },
    light: {
      background: '#ececec',
      ocean: '#ffffff',
      rim: '#bdbdbd',
      land: '#3a3a3a',
      atmosphere: '#cfcfcf',
      arcStart: '#6b6b6b',
      arcEnd: '#111111',
      head: '#111111',
      ring: '#222222',
      accent: '#111111',
    },
  },
  // Red alert: deep red routes heating up to peach.
  crimson: {
    globe: 'dots',
    background: '#0a0305',
    ocean: '#0e0507',
    rim: '#8a1c2c',
    land: '#a33545',
    atmosphere: '#e0364f',
    arcStart: '#ff3b57',
    arcEnd: '#ffc2a8',
    head: '#fff0ec',
    ring: '#ff3b57',
    accent: '#ff5a70',
    bloom: { strength: 1.0, radius: 0.5, threshold: 0.3 },
    light: {
      background: '#f8e7e7',
      ocean: '#fffafa',
      rim: '#eba0aa',
      land: '#b3283f',
      atmosphere: '#f0aeb5',
      arcStart: '#ee3f5a',
      arcEnd: '#8f0f28',
      head: '#a5142f',
      ring: '#d82a47',
      accent: '#c41f3c',
    },
  },
  // Purple haze: violet routes cooling to pale blue.
  violet: {
    globe: 'dots',
    background: '#06030f',
    ocean: '#0a0616',
    rim: '#4b2aa8',
    land: '#6a4cc4',
    atmosphere: '#7c4dff',
    arcStart: '#a06bff',
    arcEnd: '#bfe3ff',
    head: '#f3edff',
    ring: '#b48cff',
    accent: '#b794ff',
    bloom: { strength: 1.0, radius: 0.5, threshold: 0.3 },
    light: {
      background: '#ece7f8',
      ocean: '#fdfcff',
      rim: '#b7a3ee',
      land: '#5b3bb5',
      atmosphere: '#c2b2f0',
      arcStart: '#8a5cf0',
      arcEnd: '#3b1a91',
      head: '#4a249f',
      ring: '#7443dc',
      accent: '#6334cc',
    },
  },
  // Radar green: bright lime routes.
  lime: {
    globe: 'dots',
    background: '#040802',
    ocean: '#070d04',
    rim: '#3f7a12',
    land: '#5f9a2a',
    atmosphere: '#7fd61f',
    arcStart: '#b6ff3d',
    arcEnd: '#f6ffd9',
    head: '#f6ffe0',
    ring: '#b6ff3d',
    accent: '#b6ff3d',
    bloom: { strength: 0.9, radius: 0.5, threshold: 0.3 },
    light: {
      background: '#edf5e0',
      ocean: '#fdfffa',
      rim: '#a9d17a',
      land: '#4a7d16',
      atmosphere: '#bcdc92',
      arcStart: '#74b51c',
      arcEnd: '#2c5a05',
      head: '#35690a',
      ring: '#5f9a14',
      accent: '#467a0c',
    },
  },
  // Technical drawing: white lines on blue paper.
  blueprint: {
    globe: 'dots',
    grid: '#2f6fb8',
    background: '#061a33',
    ocean: '#0a2547',
    rim: '#3f7fd1',
    land: '#9cc7ff',
    atmosphere: '#4d8fe0',
    arcStart: '#ffffff',
    arcEnd: '#ffe28a',
    head: '#ffffff',
    ring: '#ffe28a',
    accent: '#ffd65c',
    // Routes over satellite pictures, where there is no blue paper.
    routes: {
      arcStart: '#4d9bff', arcEnd: '#dcebff', head: '#eaf3ff', ring: '#6fb0ff', accent: '#8fc0ff',
      light: { arcStart: '#2f6fd6', arcEnd: '#0b3a8c', head: '#12409a', ring: '#1f5fc8', accent: '#1550a8' },
    },
    bloom: { strength: 0.6, radius: 0.4, threshold: 0.55 },
    light: {
      grid: '#b4c3d6',
      background: '#f1eee3',
      ocean: '#fbf9f2',
      rim: '#9db3cf',
      land: '#1f4f8f',
      atmosphere: '#c9d5e3',
      arcStart: '#d0461d',
      arcEnd: '#8a1f05',
      head: '#a8300c',
      ring: '#d0461d',
      accent: '#c03d14',
    },
  },
};

// Color presets. Drawn views take every color from the preset. Satellite and
// terrain pictures keep their real colors: only routes, plane, text and the
// glow around the Earth change.
export const PALETTES = {
  cyan: BASE.neon,
  gold: BASE.aurum,
  aurora: BASE.aurora,
  sunset: BASE.sunset,
  mono: BASE.mono,
  blue: BASE.blueprint,
  violet: BASE.violet,
  crimson: BASE.crimson,
  lime: BASE.lime,
};
export const PALETTE_LABELS = { cyan: 'Cyan', gold: 'Gold', aurora: 'Aurora', sunset: 'Sunset', mono: 'Mono', blue: 'Blue', violet: 'Violet', crimson: 'Crimson', lime: 'Lime' };

// Routes on bright imagery are painted solid instead of glowing.
const SOLID_DAY = {
  solid: true, bloom: null, wash: true,
  arcStart: '#fff3b0', arcEnd: '#ffd21f', head: '#ffc814', ring: '#ffe14d', accent: '#ffd84d',
};
const SOLID_DAY_LIGHT = { arcStart: '#ffe36b', arcEnd: '#ffb800', head: '#ffc814', ring: '#ffd21f', accent: '#1663d6' };
const SOLID_MAP = {
  solid: true, bloom: null, wash: true,
  arcStart: '#ef3e5b', arcEnd: '#a10d3a', head: '#c2184b', ring: '#d81b50', accent: '#ff7d92',
};
const SOLID_MAP_LIGHT = { ...SOLID_MAP, accent: '#c2184b' };
const sat = (extra, light = {}) => {
  const { light: baseLight, ...dark } = BASE.earth;
  return { ...dark, clouds: true, sun: 'side', ...extra, light: { ...baseLight, ...light } };
};

// Every view. group: how the web app sorts them. colors: true when the view
// has no colors of its own and starts from a palette; palette: which one.
export const LOOKS = {
  // Satellite
  earth: { group: 'Satellite', label: 'Day & night', about: 'Sunlit side, city lights, clouds', ...sat({}) },
  clear: { group: 'Satellite', label: 'Day & night, no clouds', about: 'Sunlit side and city lights, clear sky', ...sat({ clouds: false }) },
  daylight: { group: 'Satellite', label: 'Daylight', about: 'Sun everywhere, with clouds', ...sat({ sun: 'full', ...SOLID_DAY }, SOLID_DAY_LIGHT) },
  sunny: { group: 'Satellite', label: 'Daylight, no clouds', about: 'Sun everywhere, clear sky', ...sat({ sun: 'full', clouds: false, ...SOLID_DAY }, SOLID_DAY_LIGHT) },
  night: { group: 'Satellite', label: 'City lights', about: 'The whole Earth at night', ...sat({ sun: 'none', clouds: false, atmosphere: '#2f6fd0' }) },
  // Terrain
  terrain: { group: 'Terrain', label: 'Terrain', about: 'Atlas colors with mountains', ...sat({ sun: 'full', clouds: false, image: 'earth-terrain.jpg', atmosphere: '#7fb0d8', ...SOLID_MAP }, SOLID_MAP_LIGHT) },
  relief: {
    group: 'Terrain', label: 'Relief', about: 'Mountains carved in stone', globe: 'relief',
    background: '#0b0f14', ocean: '#1b2a38', land: '#cfc4b0', rim: '#5b7389', atmosphere: '#4a6076',
    ...SOLID_MAP,
    light: { background: '#e6ebef', ocean: '#b9cbd8', land: '#f7f3ea', rim: '#ffffff', atmosphere: '#a9bccb', ...SOLID_MAP_LIGHT },
  },
  // Digital
  neon: { group: 'Digital', label: 'Dots', about: 'Land as glowing dots', globe: 'dots', colors: true, palette: 'cyan' },
  outline: { group: 'Digital', label: 'Outline', about: 'Coasts and borders in light', globe: 'outline', colors: true, palette: 'cyan' },
  hologram: { group: 'Digital', label: 'Hologram', about: 'See-through globe with scan lines', globe: 'hologram', colors: true, palette: 'aurora' },
  hex: { group: 'Digital', label: 'Hex tiles', about: 'Land built from hexagons', globe: 'hex', colors: true, palette: 'sunset' },
  blueprint: { group: 'Digital', label: 'Blueprint', about: 'Technical drawing with a grid', globe: 'outline', colors: true, palette: 'blue', gridOn: true },
  map: {
    group: 'Digital', label: 'Country map', about: 'Every country in its own color', globe: 'map',
    background: '#0a1220', ocean: '#13233a', rim: '#3a5f8f', land: '#5f7fa8', atmosphere: '#3f6ea8', line: '#0c1728',
    fills: ['#2f7f86', '#4a69a8', '#7a5a9c', '#a8604f', '#9a8440', '#4d8a5c'],
    ...SOLID_DAY,
    light: {
      background: '#e8eef5', ocean: '#cfe2f1', rim: '#ffffff', atmosphere: '#a9c6e0', line: '#ffffff',
      fills: ['#f4b8a0', '#f6d58a', '#b5d99c', '#9fd3cf', '#c3b4e3', '#f2b3c8'],
      arcStart: '#3d6fd6', arcEnd: '#12307a', head: '#12307a', ring: '#1f4fb8', accent: '#1a4bb0',
    },
  },
};

// Older names that were the dotted view in another color. They still work.
export const LOOK_ALIASES = {
  dots: ['neon'], satellite: ['earth'], aurum: ['neon', 'gold'], aurora: ['neon', 'aurora'], sunset: ['neon', 'sunset'], mono: ['neon', 'mono'],
};

export const THEMES = ['dark', 'light'];

// Text colors for each theme. HUD text sits on the background, so it flips.
const THEME_BASE = {
  dark: { theme: 'dark', text: '#f4f7fb', shade: '0,0,0', stars: true },
  light: { theme: 'light', text: '#0d1b2e', shade: '255,255,255', stars: false, bloom: null, wash: true },
};

// Colors that can be changed one by one, and what each one sets.
export const COLOR_PARTS = {
  route: { label: 'Route', keys: ['arcStart', 'ring'] },
  routeEnd: { label: 'Route end', keys: ['arcEnd'] },
  plane: { label: 'Plane', keys: ['head'] },
  text: { label: 'Highlights', keys: ['accent'] },
  land: { label: 'Land', keys: ['land'], drawn: true },
  sea: { label: 'Sea', keys: ['ocean'], drawn: true },
  glow: { label: 'Glow', keys: ['atmosphere', 'rim', 'grid'] },
  background: { label: 'Background', keys: ['background'] },
};

const viewOf = (name) => LOOKS[LOOK_ALIASES[name]?.[0] || name] || LOOKS.neon;
// Satellite and terrain pictures have no drawn land or sea to recolor.
const isPicture = (view) => view.globe === 'realistic';
export const partsFor = (name) => Object.keys(COLOR_PARTS).filter((k) => !(COLOR_PARTS[k].drawn && isPicture(viewOf(name))));

// '#f05', 'ff0055' and '#FF0055' all become '#ff0055'; anything else is null.
export function parseHex(value) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value ?? '').trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join('') : h}`;
}

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// How well two colors stand apart, from 1 (same) to 21 (black on white).
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Mix a color toward black (k below 0) or white (k above 0).
const shift = (hex, k) =>
  `#${channels(hex).map((c) => Math.round((k < 0 ? c * (1 + k) : c + (1 - c) * k) * 255).toString(16).padStart(2, '0')).join('')}`;

// Six shades of one color, for the country map: some mixed toward black,
// some toward white, so neighbors still stand apart.
function shades(hex) {
  const bright = luminance(hex) > 0.35;
  return (bright ? [0.3, 0.15, 0, -0.08, -0.16, -0.24] : [-0.35, -0.18, 0, 0.14, 0.28, 0.42]).map((k) => shift(hex, k));
}

const ROUTE_KEYS = ['arcStart', 'arcEnd', 'head', 'ring'];
const take = (from, keys) => Object.fromEntries(keys.filter((k) => from[k]).map((k) => [k, from[k]]));

// The colors a preset gives to a view that has colors of its own.
function presetFor(view, preset, theme) {
  const { light, routes, ...dark } = preset;
  const themed = theme === 'light' ? { ...dark, ...light } : dark;
  if (!isPicture(view)) {
    const c = take(themed, [...ROUTE_KEYS, 'accent', 'atmosphere', 'rim', 'land', 'ocean', 'background']);
    // On bright globes the land is solid here, not dots or lines: a pale
    // tint keeps routes and city names readable on it.
    if (theme === 'light') c.land = shift(c.land, 0.62);
    return view.fills ? { ...c, fills: shades(c.land) } : c;
  }
  // Pictures look the same in both themes, so routes do too: deep colors on
  // the pale terrain map, bright ones on the darker satellite pictures.
  const deep = { ...light, ...routes?.light };
  const bright = { ...dark, ...routes };
  const c = take(view.image ? deep : bright, ROUTE_KEYS);
  // Painted routes end in a strong color, since white is lost over clouds.
  if (view.solid && !view.image) Object.assign(c, { arcEnd: c.arcStart, head: c.arcStart });
  return { ...c, atmosphere: themed.atmosphere, accent: (theme === 'light' ? deep : bright).accent };
}

// Everything the scene needs to draw a look in a theme. palette: a name from
// PALETTES, or nothing for the look's own colors. custom: single colors on
// top, like { route: '#ff0055' }, with names from COLOR_PARTS.
export function resolveLook(name, theme = 'dark', palette, custom = {}) {
  const alias = LOOK_ALIASES[name];
  const view = viewOf(name);
  const own = Object.entries(custom || {}).map(([k, v]) => [k, parseHex(v)]).filter(([k, v]) => v && partsFor(name).includes(k));
  const colors = Object.fromEntries(own);
  let t = THEME_BASE[theme] ? theme : 'dark';
  // A chosen background decides the theme, so text always stays readable.
  if (colors.background) t = luminance(colors.background) > 0.2 ? 'light' : 'dark';
  const preset = PALETTES[palette || alias?.[1]];
  let base = view;
  if (view.colors) {
    const { globe, routes, ...rest } = preset || PALETTES[view.palette];
    base = { ...rest, ...view };
  }
  const { light, ...dark } = base;
  const look = { ...dark, ...THEME_BASE[t], ...(t === 'light' ? light : {}) };
  if (preset && !view.colors) Object.assign(look, presetFor(view, preset, t));
  if (view.gridOn) look.grid ||= look.rim;
  for (const [part, hex] of own) for (const key of COLOR_PARTS[part].keys) look[key] = hex;
  if (colors.land && look.fills) look.fills = shades(colors.land);
  if (!view.gridOn) delete look.grid;
  // City names sit on the globe, and satellite pictures are dark in any theme.
  look.lightLabels = isPicture(view) && !view.image && t === 'light';
  return look;
}

// The color each part has now, for showing in color pickers.
export function currentColors(name, theme, palette, custom) {
  const look = resolveLook(name, theme, palette, custom);
  return Object.fromEntries(partsFor(name).map((k) => [k, look[COLOR_PARTS[k].keys[0]]]));
}

// Which data files a look needs.
export const needsDots = (name) => resolveLook(name).globe === 'dots';
export const needsWorld = (name) => ['outline', 'hologram', 'hex', 'map', 'relief'].includes(resolveLook(name).globe);
