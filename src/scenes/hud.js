// On-screen text: title, flight cards, running stats, city labels and the
// closing summary. Drawn on a 2D canvas (not HTML) so that the browser can
// record it straight into a video file. Everything is a function of time.
import * as THREE from 'three';
import { span, ease, clamp01 } from './geo.js';
import { flown } from './timeline.js';
import { resolveShow } from './options.js';
import { LOGO_ASPECT } from './brand.js';

const KM_PER_MI = 1.609344;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (d) => (d ? `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '');

export const FONTS = {
  display: '"Grotesk", "Space Grotesk", system-ui, sans-serif',
  body: '"Inter", system-ui, sans-serif',
};

// Fade + rise in, fade out. Returns [opacity, y offset in rem].
function enterExit(t, start, end, inDur = 0.5, outDur = 0.4) {
  const a = ease.outCubic(span(t, start, start + inDur));
  const b = 1 - span(t, end - outDur, end);
  return [Math.max(0, Math.min(a, b)), (1 - a) * 0.8];
}

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

// logo: an image of the full Flyby logo (optional; falls back to text).
export function createHud(canvas, config, look, logo = null) {
  const show = resolveShow(config.show);
  const { flights, timeline, summary, title, subtitle } = config;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const aspect = W / H;
  // Square and tall frames stack the flight card above the running totals;
  // wide frames put them side by side.
  const portrait = aspect < 1.25;
  const feed = portrait && aspect >= 0.7;
  const rem = portrait ? W / 34 : H / 54;
  const pad = portrait ? 2.4 * rem : 3.6 * rem;
  // Reels and Stories: Instagram covers the top 13% and bottom 19% of the
  // frame with its own buttons and caption, and the right edge with icons.
  const safe = aspect < 0.7 && show.safeArea;
  const footY = safe ? H * 0.805 : H - (portrait ? (feed ? 2.8 : 4.5) : 3.6) * rem; // bottom of the lowest text
  const cardY = portrait ? footY - (show.stats ? (feed ? 6.7 : safe ? 6.4 : 9.5) : 0) * rem : H - 3.6 * rem; // bottom of the flight card
  const topY = (safe ? 0.135 * H : (portrait ? (feed ? 2.6 : 4) : 3.2) * rem) + 0.5 * rem;
  const padR = safe ? 4.6 * rem : pad;
  const accent = look.accent;
  const ink = look.text || '#f4f7fb';
  const shade = look.shade || '0,0,0'; // shadows and vignette
  const bg = rgb(look.background);
  const useLogo = show.brandStyle !== 'text' && logo;

  const units = show.units === 'mi' ? 'mi' : 'km';
  const dist = (km) => (units === 'mi' ? km / KM_PER_MI : km);

  const placeName = (ap, code) =>
    show.names === 'code' ? code : show.names === 'airport' ? ap.name || ap.city : ap.city || ap.name;

  // ---- text helpers -------------------------------------------------------
  // Draw text with letter spacing (in em) and return its width.
  // The arrow is drawn, not typed: the fonts have none, and every phone would
  // put in a different one of its own.
  const ARROW = 0.92; // its width, in em
  function drawArrow(x, y, size, weight) {
    const l = x + 0.08 * size;
    const r = x + (ARROW - 0.08) * size;
    const head = 0.24 * size;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = (weight >= 500 ? 0.1 : 0.075) * size;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(l, y);
    ctx.lineTo(r, y);
    ctx.moveTo(r - head, y - head);
    ctx.lineTo(r, y);
    ctx.lineTo(r - head, y + head);
    ctx.stroke();
    ctx.restore();
  }
  // Letters as people see them: a flag or a family is one, not several.
  const cutter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
  const letters = (str) => (cutter ? [...cutter.segment(str)].map((s) => s.segment) : [...str]);
  const charWidth = (ch, size) => (ch === '→' ? ARROW * size : ctx.measureText(ch).width);

  function measure(text, size, spacing = 0) {
    if (!spacing) return text.split('→').reduce((w, part, i) => w + (i ? ARROW * size : 0) + ctx.measureText(part).width, 0);
    let w = 0;
    const all = letters(text);
    for (const ch of all) w += charWidth(ch, size);
    return w + spacing * size * Math.max(0, all.length - 1);
  }
  function text(str, x, y, { size, weight = 400, family = FONTS.body, color = ink, alpha = 1, spacing = 0, align = 'left', shadow = 0, shade: halo = shade, edge = '' }) {
    if (!str || alpha <= 0.001) return 0;
    ctx.font = `${weight} ${size}px ${family}`;
    // The fade goes into the colors: Safari ignores globalAlpha on text that
    // has a shadow, and would draw it at full strength.
    const a = Math.min(1, alpha);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(${rgb(color)},${a})`;
    ctx.textBaseline = 'middle';
    ctx.shadowColor = `rgba(${halo},0.75)`;
    ctx.shadowBlur = shadow * rem;
    const w = measure(str, size, spacing);
    let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    if (edge) {
      // A rim in another color, for text that runs over light and dark.
      ctx.strokeStyle = `rgba(${edge},${0.7 * a})`;
      ctx.lineWidth = 0.26 * size;
      ctx.lineJoin = 'round';
    }
    if (!spacing) {
      ctx.textAlign = 'left';
      if (edge) ctx.strokeText(str, cx, y);
      if (str === '→') drawArrow(cx, y, size, weight);
      else ctx.fillText(str, cx, y);
    } else {
      ctx.textAlign = 'left';
      for (const ch of letters(str)) {
        if (ch === '→') drawArrow(cx, y, size, weight);
        else {
          if (edge) ctx.strokeText(ch, cx, y);
          ctx.fillText(ch, cx, y);
        }
        cx += charWidth(ch, size) + spacing * size;
      }
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    return w;
  }
  // Largest font size (up to `size`) that fits `maxWidth`.
  function fit(str, size, maxWidth, weight, family, spacing = 0) {
    ctx.font = `${weight} ${size}px ${family}`;
    const w = measure(str, size, spacing);
    return w > maxWidth ? (size * maxWidth) / w : size;
  }

  // The Flyby mark: the logo, or the name in letters. (x, y) is the
  // vertical middle at the left, center or right edge. Returns its width.
  function brand(x, y, h, { align = 'left', alpha = 1, textSize = h * 0.55 } = {}) {
    if (alpha <= 0.001) return 0;
    if (!useLogo) {
      return text('FLYBY', x, y, { size: textSize, weight: 700, family: FONTS.display, color: accent, spacing: 0.4, align, alpha });
    }
    const w = h * LOGO_ASPECT.full;
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    ctx.globalAlpha = alpha;
    ctx.drawImage(logo, left, y - h / 2, w, h);
    ctx.globalAlpha = 1;
    return w;
  }

  // Signs the opening and the closing screen, like a film credit: centered at
  // the bottom, in the same spot both times and clear of the globe's title.
  function signature(alpha) {
    const h = 2.3 * rem;
    brand(W / 2, footY - h / 2, h, { align: 'center', alpha: alpha * 0.95, textSize: rem });
  }

  // Airline and flight number, e.g. "IndiGo 6E5099" or "6E5099".
  function airlineLine(f) {
    const flight = show.flightNumber ? f.flight : '';
    if (!show.airline) return flight;
    const al = show.airlineAs === 'code' ? f.airlineCode || f.airline : f.airline;
    if (show.airlineAs === 'code' && flight && al && flight.startsWith(al)) return flight;
    return [al, flight].filter(Boolean).join(' ');
  }

  // Where everything on a flight's card goes. Worked out once per flight.
  const cardW = portrait ? W - pad - padR : Math.min(46 * rem, W * 0.55);
  const cityOf = (i, end) => placeName(flights[i][`${end}Airport`], flights[i][end]);
  const cards = [];
  function card(i) {
    if (cards[i]) return cards[i];
    const f = flights[i];
    const [left, right] = [cityOf(i, 'from'), cityOf(i, 'to')];
    const size = fit(`${left} → ${right}`, (portrait ? (feed ? 2.2 : 2.6) : 3.1) * rem, cardW, 700, FONTS.display);
    ctx.font = `700 ${size}px ${FONTS.display}`;
    const arrowX = pad + measure(left, size) + 0.3 * size;
    ctx.font = `500 ${size}px ${FONTS.display}`;
    const rightX = arrowX + measure('→', size) + 0.3 * size;
    // The details line, in parts, so only the parts that differ have to change.
    const parts = [
      ['codes', show.codes && show.names !== 'code' && `${f.from} → ${f.to}`],
      ['date', show.date && fmtDate(f.date)],
      ['distance', show.distance && `${fmt(dist(f.km))} ${units}`],
      ['airline', airlineLine(f)],
    ].filter(([, str]) => str).map(([kind, str]) => ({ kind, str }));
    const SEP = '   ·   ';
    const meta = parts.map((x) => x.str).join(SEP);
    const metaSize = meta ? fit(meta, rem, cardW, 400, FONTS.body, 0.12) : 0;
    ctx.font = `400 ${metaSize}px ${FONTS.body}`;
    let x = pad;
    for (const part of parts) {
      part.x = x;
      x += measure(part.str, metaSize, 0.12) + measure(SEP, metaSize, 0.12) + 0.24 * metaSize;
    }
    const sepBack = 0.5 * (measure(SEP, metaSize, 0.12) + 0.24 * metaSize) + 0.15 * metaSize; // from a part back to its dot
    return (cards[i] = { left, right, size, arrowX, rightX, parts, metaSize, sepBack, metaH: meta ? metaSize + 0.9 * rem : 0 });
  }

  // ---- names on the globe ---------------------------------------------------
  // Both ends of the current flight are named, and places already visited stay
  // named, more quietly. Which names show, and when, is planned for the whole
  // video in advance: judged frame by frame they would flicker as the globe
  // turns. A name that leaves stays away for a while, and every change fades.
  const LABEL = 1.15 * rem;
  const STEP = 0.1; // seconds between looks ahead
  const SHORTEST = 1.2; // a name shows at least this long
  const AWAY = 2.5; // and once gone, stays gone at least this long
  const FADE = 0.35;
  let places = null;

  function planLabels(arcs, aim, taken) {
    const found = new Map();
    const at = (arc, end) => {
      const code = arc.f[end];
      const ap = arc.f[`${end}Airport`];
      const name = ap.city || ap.name;
      const pos = arc.curve.getPointAt(end === 'from' ? 0 : 1);
      // Airports of one city share one name, which moves to the one in use:
      // landing at Osaka ITM and leaving from KIX never says Osaka twice.
      // A flight between the two needs both names.
      const within = arc.f.fromAirport.city && arc.f.fromAirport.city === arc.f.toAirport.city;
      let pl = found.get(code) || (!within && [...found.values()].find((q) => q.name === name && q.pos.angleTo(pos) < 0.025));
      if (!pl) {
        ctx.font = `500 ${LABEL}px ${FONTS.display}`;
        pl = { name, pos, nameW: measure(name, LABEL), visits: 0, votes: 0, east: 0, states: [], fits: [], runs: [] };
      }
      found.set(code, pl);
      ctx.font = `400 ${0.8 * rem}px ${FONTS.body}`;
      pl.airport = { code, pos, codeW: show.codes ? 0.6 * rem + measure(code, 0.8 * rem, 0.2) : 0 };
      return pl;
    };
    // Each name keeps to one side of its airport for the whole video.
    const follow = timeline.camera === 'follow';
    const vote = (arc, end) => {
      if (follow) {
        // Out of the plane's way: below when it leaves northward or arrives
        // from the north, else above.
        const y = arc.curve.getPointAt(end === 'from' ? 0 : 1).normalize().y;
        return arc.curve.getPointAt(end === 'from' ? 0.1 : 0.9).normalize().y >= y ? 1 : -1;
      }
      // On short hops along a line of latitude the western name goes left, or
      // it would run into the eastern one.
      const { fromAirport: a, toAirport: b } = arc.f;
      const east = ((b.lon - a.lon + 540) % 360) - 180;
      const flat = Math.abs(b.lat - a.lat) < 0.5 * Math.abs(east) * Math.cos((a.lat * Math.PI) / 180);
      if (arc.angle >= 0.15 || !flat) return 0;
      return (end === 'from') === east > 0 ? 1 : -1;
    };
    arcs.forEach((arc, i) => {
      const ends = [at(arc, 'from'), at(arc, 'to')];
      ends.forEach((pl, k) => {
        pl.visits++;
        pl.votes += vote(arc, k ? 'to' : 'from');
        const { fromAirport: a, toAirport: b } = arc.f;
        pl.east += Math.sign(((b.lon - a.lon + 540) % 360) - 180) * (k ? -1 : 1);
      });
      for (const pl of new Set(found.values())) {
        // rank: who gets the spot when two names would overlap.
        const k = ends.indexOf(pl);
        pl.states[i] = { level: k >= 0 ? 1 : 0.5, rank: k >= 0 ? 1000 - k : pl.visits, ...pl.airport };
      }
    });
    const all = [...new Set(found.values())];
    for (const pl of all) {
      if (!follow) pl.side = pl.votes > 0 ? 'left' : 'right';
      // Planes both above and below: the name goes beside its airport.
      else if (Math.abs(pl.votes) < pl.visits * 0.5) pl.side = pl.east > 0 ? 'left' : 'right';
      else pl.side = pl.votes > 0 ? 'below' : 'above';
    }

    // Look ahead: where does each name fit, moment by moment?
    const steps = Math.ceil((timeline.flightsEnd - timeline.intro) / STEP);
    let i = 0;
    for (let n = 0; n <= steps; n++) {
      const t = Math.min(timeline.intro + n * STEP, timeline.flightsEnd - 1e-4);
      while (i < segs.length - 1 && t >= segs[i].end) i++;
      const camera = aim(t);
      const placed = [];
      for (const pl of all.filter((q) => q.states[i]).sort((a, b) => b.states[i].rank - a.states[i].rank)) {
        const p = project(pl.states[i].pos, camera);
        if (p.facing < 0.15 || Math.min(p.x, W - p.x, p.y, H - p.y) < rem) continue;
        const box = labelBox(pl, p, pl.states[i].level === 1 ? pl.states[i].codeW : 0);
        const hit = (b, gap) => box.x < b.x + b.w + gap && box.x + box.w > b.x - gap && box.y - 0.8 * rem < b.y + b.h + gap && box.y + 0.8 * rem > b.y - gap;
        if (taken.some((b) => hit(b, 0.2 * rem)) || placed.some((b) => hit(b, 0.1 * rem))) continue;
        placed.push({ x: box.x, y: box.y - 0.8 * rem, w: box.w, h: 1.6 * rem });
        pl.fits[n] = pl.states[i].level === 1 ? 3 : 1; // counts for more during its own flights
      }
    }
    // Keep the best stretches of each name and drop the ones in between.
    for (const pl of all) {
      const runs = [];
      for (let n = 0; n <= steps; n++) {
        if (!pl.fits[n]) continue;
        if (!pl.fits[n - 1]) runs.push({ from: timeline.intro + n * STEP, to: 0, score: 0 });
        const run = runs[runs.length - 1];
        run.to = timeline.intro + n * STEP;
        run.score += pl.fits[n];
      }
      for (const run of runs.sort((a, b) => b.score - a.score)) {
        if (run.to - run.from >= SHORTEST && pl.runs.every((o) => run.from - o.to >= AWAY || o.from - run.to >= AWAY)) pl.runs.push(run);
      }
    }
    places = all;
  }

  function labelBox(pl, p, codeW) {
    const w = pl.nameW + codeW;
    const gap = 1.1 * rem;
    // Near the frame's edge a name stops there and slips underneath, because
    // jumping to the other side would show.
    const left = pl.side === 'left';
    const over = left ? pad - (p.x - gap - w) : p.x + gap + w - (W - pad);
    const x = left ? p.x - gap - w + Math.max(0, over) : p.x + gap - Math.max(0, over);
    const dy = pl.side === 'below' ? 4 : pl.side === 'above' ? -4 : 2.4 * clamp01(over / (2.5 * rem));
    return { x, y: p.y + dy * rem, w };
  }

  function drawLabels(t, i, camera, live) {
    const seg = segs[i];
    const p = ease.inOutSine(span(t, seg.start, seg.start + Math.min(0.5, (seg.end - seg.start) * 0.36)));
    const onDark = look.lightLabels ? { color: '#f4f7fb', shade: '0,0,0', edge: '13,27,46' } : {}; // names can hang over the pale sky
    for (const pl of places) {
      const run = pl.runs.find((q) => t >= q.from && t <= q.to);
      if (!run) continue;
      const now = pl.states[i];
      const was = pl.states[i - 1] || now;
      const level = was.level + (now.level - was.level) * p;
      const hot = clamp01(level * 2 - 1); // 1 in the current flight, 0 at rest
      const alpha = live * level * Math.min(span(t, run.from, run.from + FADE), 1 - span(t, run.to - FADE, run.to));
      if (alpha <= 0) continue;
      const spot = was.code === now.code ? now.pos : was.pos.clone().lerp(now.pos, p);
      const { x, y } = labelBox(pl, project(spot, camera), hot * (was.codeW + (now.codeW - was.codeW) * p));
      text(pl.name, x, y, { ...onDark, size: LABEL, weight: 500, family: FONTS.display, alpha, shadow: 1 });
      const code = (c, share) => text(c, x + pl.nameW + 0.6 * rem, y, { size: 0.8 * rem, spacing: 0.2, color: accent, ...onDark, alpha: alpha * hot * share, shadow: 1 });
      if (!show.codes) continue;
      if (was.code !== now.code && p < 1) code(was.code, 1 - p);
      code(now.code, was.code === now.code ? 1 : p);
    }
  }

  // Running totals at the moment each flight lands.
  const segs = timeline.segments;
  const cumKm = [];
  const cumCountries = [];
  const seen = new Set();
  let km = 0;
  flights.forEach((f, i) => {
    km += f.km;
    cumKm[i] = km;
    seen.add(f.fromAirport.cc).add(f.toAirport.cc);
    cumCountries[i] = seen.size;
  });

  const around = summary.aroundEarth;
  const headline = around >= 1 ? `${around.toFixed(1)}× around the Earth` : `${Math.round(around * 100)}% of the way around the Earth`;
  const outroItems = [
    [fmt(summary.flights), summary.flights === 1 ? 'flight' : 'flights'],
    [fmt(dist(summary.km)), units === 'mi' ? 'miles' : 'kilometres'],
    [fmt(summary.hours), 'hours in the air'],
    [fmt(summary.countries), summary.countries === 1 ? 'country' : 'countries'],
    [fmt(summary.airports), 'airports'],
  ];

  let boxes = [];
  const v = new THREE.Vector3();
  function project(pos, camera) {
    v.copy(pos);
    const facing = pos.clone().normalize().dot(camera.position.clone().sub(pos).normalize());
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, facing };
  }

  function drawVignette(fade) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    g.addColorStop(0, `rgba(${shade},0)`);
    g.addColorStop(1, `rgba(${shade},${look.theme === 'light' ? 0.5 : 0.55})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (look.wash || safe) {
      // Soft wash of the background color behind the corner text, so a
      // bright globe never runs through it.
      const from = safe ? 0.48 : 0.62;
      const b = ctx.createLinearGradient(0, H, 0, H * from);
      b.addColorStop(0, `rgba(${bg},0.95)`);
      if (safe) b.addColorStop(0.62, `rgba(${bg},0.8)`);
      b.addColorStop(1, `rgba(${bg},0)`);
      ctx.fillStyle = b;
      ctx.fillRect(0, H * from, W, H * (1 - from));
      const to = safe ? 0.26 : 0.2;
      const tp = ctx.createLinearGradient(0, 0, 0, H * to);
      tp.addColorStop(0, `rgba(${bg},0.85)`);
      if (safe) tp.addColorStop(0.55, `rgba(${bg},0.6)`);
      tp.addColorStop(1, `rgba(${bg},0)`);
      ctx.fillStyle = tp;
      ctx.fillRect(0, 0, W, H * to);
    }
    if (fade > 0) {
      ctx.fillStyle = `rgba(${bg},${fade})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  return {
    // Called once, with every route and a way to aim the camera at any time.
    plan(arcs, aim) {
      if (!show.labels || !segs.length) return;
      // Where the card, title and totals sit, from the middle of a flight.
      const seg = segs[0];
      const t = (seg.start + seg.end) / 2;
      this.update(t, { arc: arcs[0], seg, fly: 0.5 }, aim(t));
      planLabels(arcs, aim, boxes);
    },
    update(t, active, camera) {
      ctx.clearRect(0, 0, W, H);
      // Areas already holding text this frame, so globe labels can avoid them.
      boxes = [];
      drawVignette(span(t, timeline.duration - 0.8, timeline.duration));

      // ---- opening title -----------------------------------------------------
      const [io, iy] = enterExit(t, 0.4, timeline.intro - 0.05, 0.9, 0.5);
      if (io > 0) {
        // Tall frames: below the globe, not across it.
        const cy = H * (aspect < 0.7 ? 0.6 : 0.5) + iy * rem;
        if (show.brand) signature(io);
        if (show.title) {
          const size = fit(title, (portrait ? 4 : 5.2) * rem, W - 2 * pad, 700, FONTS.display);
          text(title, W / 2, cy, { size, weight: 700, family: FONTS.display, align: 'center', alpha: io, shadow: 3 });
        }
        text(subtitle.toUpperCase(), W / 2, cy + 4.2 * rem, { size: 1.15 * rem, spacing: 0.3, align: 'center', alpha: io * 0.75 });
      }

      // ---- corner brand + title ---------------------------------------------------
      const live = Math.min(span(t, timeline.intro - 0.05, timeline.intro + 0.55), 1 - span(t, timeline.flightsEnd, timeline.flightsEnd + 0.6));
      if (live > 0) {
        const by = topY;
        // The title has the left corner to itself, the mark has the right.
        const markW = show.brand ? brand(W - pad, by, 1.9 * rem, { align: 'right', alpha: live * 0.9, textSize: 0.85 * rem }) + 1.6 * rem : 0;
        if (show.title) {
          const size = fit(title.toUpperCase(), 0.95 * rem, W - 2 * pad - markW, 400, FONTS.body, 0.22);
          text(title.toUpperCase(), pad, by, { size, spacing: 0.22, alpha: live * 0.8 });
        }
        boxes.push({ x: 0, y: by - 1.4 * rem, w: W, h: 2.8 * rem });
      }

      // ---- running totals ----------------------------------------------------------
      if (show.stats && live > 0) {
        let kmNow = 0;
        let flightsNow = 0;
        let countriesNow = 0;
        segs.forEach((seg, i) => {
          const p = flown(seg, t);
          if (p >= 1) {
            kmNow = cumKm[i];
            flightsNow = i + 1;
            countriesNow = cumCountries[i];
          } else if (p > 0) {
            kmNow = (cumKm[i - 1] || 0) + flights[i].km * p;
            countriesNow = cumCountries[i - 1] || 0;
          }
        });
        const cols = [
          [fmt(dist(kmNow)), units === 'mi' ? 'MILES FLOWN' : 'KM FLOWN'],
          [fmt(flightsNow), 'FLIGHTS'],
          [fmt(countriesNow), 'COUNTRIES'],
        ];
        const bottom = footY;
        const numY = bottom - 0.72 * rem - 0.5 * rem - 1.05 * rem;
        const labY = bottom - 0.36 * rem;
        const widths = cols.map(([n, l]) => {
          ctx.font = `500 ${2.1 * rem}px ${FONTS.display}`;
          const a = measure(n, 2.1 * rem);
          ctx.font = `400 ${0.72 * rem}px ${FONTS.body}`;
          return Math.max(a, measure(l, 0.72 * rem, 0.3));
        });
        boxes.push(portrait
          ? { x: 0, y: numY - 1.6 * rem, w: W, h: H - numY + 1.6 * rem }
          : { x: W - pad - widths.reduce((a, b) => a + b, 0) - 3 * rem * (cols.length - 1) - rem, y: numY - 1.6 * rem, w: W, h: H - numY + 1.6 * rem });
        if (portrait) {
          // Spread across the bottom, left-aligned columns.
          const gap = (W - pad - padR - widths.reduce((a, b) => a + b, 0)) / (cols.length - 1);
          let x = pad;
          cols.forEach(([n, l], i) => {
            text(n, x, numY, { size: 2.1 * rem, weight: 500, family: FONTS.display, alpha: live });
            text(l, x, labY, { size: 0.72 * rem, spacing: 0.3, alpha: live * 0.6 });
            x += widths[i] + gap;
          });
        } else {
          let x = W - pad;
          for (let i = cols.length - 1; i >= 0; i--) {
            const [n, l] = cols[i];
            text(n, x, numY, { size: 2.1 * rem, weight: 500, family: FONTS.display, alpha: live, align: 'right' });
            text(l, x, labY, { size: 0.72 * rem, spacing: 0.3, alpha: live * 0.6, align: 'right' });
            x -= widths[i] + 3 * rem;
          }
        }
      }

      // ---- flight card + labels -----------------------------------------------------
      if (active) {
        const { seg, fly } = active;
        const dur = seg.end - seg.start;
        const i = seg.index;
        // The card stays up from the first flight to the last. Between two
        // flights only what differs changes, and nothing is ever blank: words
        // in both stay or slide, the others roll over like a departure board.
        // p: 0 is still the old flight, 1 is all the new one.
        const p = i ? span(t, seg.start, seg.start + Math.min(0.55, dur * 0.4)) : 1;
        const enter = i ? 1 : ease.outCubic(span(t, seg.start + 0.05, seg.start + Math.min(0.5, dur * 0.35)));
        const leave = i === segs.length - 1 ? 1 - span(t, seg.end - Math.min(0.3, dur * 0.2), seg.end) : 1;
        const co = Math.min(enter, leave);
        if (co > 0) {
          const now = card(i);
          const old = p < 1 ? card(i - 1) : now;
          const smooth = (q) => q * q * (3 - 2 * q);
          const move = smooth(p);
          const mix = (from, to) => from + (to - from) * move;
          // Rolls one spot from its old words to its new ones: draw(alpha, dy)
          // for each. It happens inside the line's own height, so it never
          // runs into the lines above and below. The window for it closes
          // gradually, or the soft shadows would be cut off with a jump.
          const roll = (mid, h, drawOld, drawNew, r = move) => {
            if (r <= 0) return drawOld?.(1, 0);
            if (r >= 1) return drawNew?.(1, 0);
            const half = h / 2 + 1.4 * rem * clamp01(1 - 5 * Math.min(r, 1 - r));
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, mid - half, W, 2 * half);
            ctx.clip();
            drawOld?.(Math.min(1, 1.7 * (1 - r)), -r * h);
            drawNew?.(Math.min(1, 1.7 * r), (1 - r) * h);
            ctx.restore();
            return undefined;
          };
          let y = cardY + (1 - enter) * 0.8 * rem;
          const cardBottom = y;
          // Built from the bottom up so hidden lines leave no gaps.
          if (show.progress) {
            const w = 18 * rem;
            y -= 0.14 * rem;
            ctx.globalAlpha = 1; // the fade is in the colors, as in text()
            ctx.fillStyle = `rgba(${rgb(ink)},${0.15 * co})`;
            ctx.fillRect(pad, y, w, 0.14 * rem);
            ctx.fillStyle = `rgba(${rgb(accent)},${co})`;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 0.8 * rem;
            // The full line empties to the right as the next one fills.
            if (p < 1) ctx.fillRect(pad + w * move, y, w * (1 - move), 0.14 * rem);
            ctx.fillRect(pad, y, w * fly, 0.14 * rem);
            ctx.shadowBlur = 0;
            ctx.globalAlpha = 1;
            y -= 1.3 * rem;
          }

          // Details: each part that is the same in both flights stays.
          const metaSize = old.metaSize && now.metaSize ? mix(old.metaSize, now.metaSize) : now.metaSize || old.metaSize;
          const detail = (str, x, size) => (alpha, dy) => text(str, x, y - 0.5 * metaSize + dy, { size, spacing: 0.12, alpha: co * alpha * 0.75, shadow: 1 });
          for (const kind of ['codes', 'date', 'distance', 'airline']) {
            const a = old.parts.find((q) => q.kind === kind);
            const b = now.parts.find((q) => q.kind === kind);
            if (!a && !b) continue;
            if (a && b && a.str === b.str) detail(b.str, mix(a.x, b.x), metaSize)(1, 0);
            else roll(y - 0.5 * metaSize, 1.5 * metaSize, a && detail(a.str, a.x, old.metaSize), b && detail(b.str, b.x, now.metaSize));
            const dotA = a && old.parts.indexOf(a) > 0;
            const dotB = b && now.parts.indexOf(b) > 0;
            const alpha = (dotA ? 1 - move : 0) + (dotB ? move : 0);
            if (alpha > 0) detail('·', dotA && dotB ? mix(a.x - old.sepBack, b.x - now.sepBack) : dotB ? b.x - now.sepBack : a.x - old.sepBack, metaSize)(alpha, 0);
          }
          y -= mix(old.metaH, now.metaH);

          // The route.
          const size = mix(old.size, now.size);
          y -= 0.55 * size;
          const word = (str, x, s) => (alpha, dy) => text(str, x, y + dy, { size: s, weight: 700, family: FONTS.display, alpha: co * alpha, shadow: 2 });
          const h = 1.2 * size; // the height a word rolls through
          const arrow = (x, s) => (alpha, dy) => text('→', x, y + dy, { size: s, weight: 500, family: FONTS.display, color: accent, alpha: co * alpha });
          if (old !== now && now.left === old.right && now.left !== old.left) {
            // Flying on from where the last flight landed: the whole line moves
            // left like one long journey. The old city leaves on the left, the
            // shared one takes its place, and the new one follows from the right.
            const dx = (old.rightX - pad) * (1 - move); // how far the new line still has to go
            const gone = 1 - span(move, 0.1, 0.75);
            if (gone > 0) {
              word(old.left, pad + dx - (old.rightX - pad), old.size)(gone, 0);
              arrow(old.arrowX + dx - (old.rightX - pad), old.size)(gone, 0);
            }
            word(now.left, pad + dx, size)(1, 0);
            const come = span(move, 0.15, 0.8);
            if (come > 0) {
              arrow(now.arrowX + dx, now.size)(come, 0);
              word(now.right, now.rightX + dx, now.size)(come, 0);
            }
          } else {
            if (now.left === old.left) word(now.left, pad, size)(1, 0);
            else roll(y, h, word(old.left, pad, old.size), word(now.left, pad, now.size));
            if (now.right === old.right) word(now.right, mix(old.rightX, now.rightX), size)(1, 0);
            else roll(y, h, word(old.right, old.rightX, old.size), word(now.right, now.rightX, now.size));
            arrow(mix(old.arrowX, now.arrowX), size)(1, 0);
          }
          y -= 0.55 * size + 0.7 * rem;
          if (show.counter) {
            const n = p < 0.5 ? i : i + 1;
            const idx = `${String(n).padStart(2, '0')} / ${String(segs.length).padStart(2, '0')}`;
            text(idx, pad, y - 0.45 * rem, { size: 0.9 * rem, weight: 500, family: FONTS.display, color: accent, spacing: 0.3, alpha: co });
            y -= 1.2 * rem;
          }
          boxes.push({ x: 0, y: y - 0.6 * rem, w: pad + cardW + rem, h: cardBottom - y + 1.6 * rem });
        }
      }
      if (places && live > 0 && t >= timeline.intro) {
        const next = segs.findIndex((seg) => t < seg.end);
        drawLabels(t, next < 0 ? segs.length - 1 : next, camera, live);
      }

      // ---- closing summary --------------------------------------------------------------
      if (show.summary && t > timeline.flightsEnd) {
        const o0 = timeline.flightsEnd + 0.6;
        const end = timeline.duration + 1;
        const cy = aspect < 0.7 ? H * 0.54 : H / 2 + (portrait ? -2 * rem : 0);
        const back = span(t, timeline.flightsEnd, timeline.flightsEnd + 1);
        const g = ctx.createRadialGradient(W / 2, cy, 0, W / 2, cy, Math.max(W, H) * 0.6);
        g.addColorStop(0, `rgba(${shade},${0.55 * back})`);
        g.addColorStop(0.6, `rgba(${shade},${0.15 * back})`);
        g.addColorStop(1, `rgba(${shade},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        let [o, dy] = enterExit(t, o0, end, 0.7);
        if (show.title) text(title.toUpperCase(), W / 2, cy - 5.6 * rem + dy * rem, { size: fit(title.toUpperCase(), rem, W - 2 * pad, 700, FONTS.display, 0.5), weight: 700, family: FONTS.display, color: accent, spacing: 0.5, align: 'center', alpha: o });
        [o, dy] = enterExit(t, o0 + 0.35, end, 0.8);
        const hs = fit(headline, (portrait ? 3 : 4.2) * rem, W - 2 * pad, 700, FONTS.display);
        text(headline, W / 2, cy - 2.4 * rem + dy * rem, { size: hs, weight: 700, family: FONTS.display, align: 'center', alpha: o, shadow: 2 });

        // Stats grid: one row in wide frames, rows of three in tall ones.
        const perRow = portrait ? 3 : outroItems.length;
        const rows = [];
        for (let i = 0; i < outroItems.length; i += perRow) rows.push(outroItems.slice(i, i + perRow));
        const gap = (portrait ? 2.6 : 3.6) * rem;
        rows.forEach((row, r) => {
          const widths = row.map(([n, l]) => {
            ctx.font = `500 ${2.8 * rem}px ${FONTS.display}`;
            const a = measure(n, 2.8 * rem);
            ctx.font = `400 ${0.85 * rem}px ${FONTS.body}`;
            return Math.max(a, measure(l.toUpperCase(), 0.85 * rem, 0.25));
          });
          const total = widths.reduce((a, b) => a + b, 0) + gap * (row.length - 1);
          let x = W / 2 - total / 2;
          const rowY = cy + 2.4 * rem + r * 5.4 * rem;
          row.forEach(([n, l], i) => {
            const k = r * perRow + i;
            const [io2, idy] = enterExit(t, o0 + 1.0 + k * 0.18, end, 0.6);
            const cx = x + widths[i] / 2;
            text(n, cx, rowY + idy * rem, { size: 2.8 * rem, weight: 500, family: FONTS.display, color: accent, align: 'center', alpha: io2 });
            text(l.toUpperCase(), cx, rowY + 2.2 * rem + idy * rem, { size: 0.85 * rem, spacing: 0.25, align: 'center', alpha: io2 * 0.7 });
            x += widths[i] + gap;
          });
        });
        if (show.brand) {
          [o] = enterExit(t, o0 + 2.2, end, 0.8);
          signature(o);
        }
      }
    },
  };
}
