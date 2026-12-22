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
  function measure(text, size, spacing = 0) {
    if (!spacing) return ctx.measureText(text).width;
    let w = 0;
    for (const ch of text) w += ctx.measureText(ch).width;
    return w + spacing * size * Math.max(0, [...text].length - 1);
  }
  function text(str, x, y, { size, weight = 400, family = FONTS.body, color = ink, alpha = 1, spacing = 0, align = 'left', shadow = 0, shade: halo = shade }) {
    if (!str || alpha <= 0.001) return 0;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.textBaseline = 'middle';
    ctx.shadowColor = `rgba(${halo},0.75)`;
    ctx.shadowBlur = shadow * rem;
    const w = measure(str, size, spacing);
    let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    if (!spacing) {
      ctx.textAlign = 'left';
      ctx.fillText(str, cx, y);
    } else {
      ctx.textAlign = 'left';
      for (const ch of str) {
        ctx.fillText(ch, cx, y);
        cx += ctx.measureText(ch).width + spacing * size;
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

  // Airline and flight number, e.g. "IndiGo 6E5099" or "6E5099".
  function airlineLine(f) {
    const flight = show.flightNumber ? f.flight : '';
    if (!show.airline) return flight;
    const al = show.airlineAs === 'code' ? f.airlineCode || f.airline : f.airline;
    if (show.airlineAs === 'code' && flight && al && flight.startsWith(al)) return flight;
    return [al, flight].filter(Boolean).join(' ');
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
    update(t, active, camera) {
      ctx.clearRect(0, 0, W, H);
      // Areas already holding text this frame, so globe labels can avoid them.
      const boxes = [];
      const hits = (x, y, w, h) => boxes.some((b) => x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y);
      drawVignette(span(t, timeline.duration - 0.8, timeline.duration));

      // ---- opening title -----------------------------------------------------
      const [io, iy] = enterExit(t, 0.4, timeline.intro + 0.2, 0.9, 0.6);
      if (io > 0) {
        // Tall frames: below the globe, not across it.
        const cy = H * (aspect < 0.7 ? 0.6 : 0.5) + iy * rem;
        if (show.brand) brand(W / 2, cy - (useLogo ? 5.2 : 4.4) * rem, 2.8 * rem, { align: 'center', alpha: io, textSize: rem });
        if (show.title) {
          const size = fit(title, (portrait ? 4 : 5.2) * rem, W - 2 * pad, 700, FONTS.display);
          text(title, W / 2, cy, { size, weight: 700, family: FONTS.display, align: 'center', alpha: io, shadow: 3 });
        }
        text(subtitle.toUpperCase(), W / 2, cy + 4.2 * rem, { size: 1.15 * rem, spacing: 0.3, align: 'center', alpha: io * 0.75 });
      }

      // ---- corner brand + title ---------------------------------------------------
      const live = Math.min(span(t, timeline.intro - 0.2, timeline.intro + 0.6), 1 - span(t, timeline.flightsEnd, timeline.flightsEnd + 0.6));
      if (live > 0) {
        const by = topY;
        let bx = pad;
        if (show.brand) bx += brand(bx, by, 2.0 * rem, { alpha: live, textSize: 0.85 * rem }) + 1.1 * rem;
        if (show.title) {
          const size = fit(title.toUpperCase(), 0.85 * rem, W - pad - bx, 400, FONTS.body, 0.22);
          text(title.toUpperCase(), bx, by, { size, spacing: 0.22, alpha: live * 0.7 });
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
        const { arc, seg, fly } = active;
        const f = arc.f;
        const dur = seg.end - seg.start;
        const [co, cyOff] = enterExit(t, seg.start + 0.05, seg.end, Math.min(0.45, dur * 0.3), Math.min(0.3, dur * 0.2));
        if (co > 0) {
          const maxW = portrait ? W - pad - padR : Math.min(46 * rem, W * 0.55);
          let y = cardY + cyOff * rem;
          const cardBottom = y;
          // Built from the bottom up so hidden lines leave no gaps.
          if (show.progress) {
            y -= 0.14 * rem;
            ctx.globalAlpha = co;
            ctx.fillStyle = `rgba(${rgb(ink)},0.15)`;
            ctx.fillRect(pad, y, 18 * rem, 0.14 * rem);
            ctx.fillStyle = accent;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 0.8 * rem;
            ctx.fillRect(pad, y, 18 * rem * fly, 0.14 * rem);
            ctx.shadowBlur = 0;
            ctx.globalAlpha = 1;
            y -= 1.3 * rem;
          }
          const meta = [
            show.codes && show.names !== 'code' && `${f.from} → ${f.to}`,
            show.date && fmtDate(f.date),
            show.distance && `${fmt(dist(f.km))} ${units}`,
            airlineLine(f),
          ].filter(Boolean);
          if (meta.length) {
            const line = meta.join('   ·   ');
            const size = fit(line, rem, maxW, 400, FONTS.body, 0.12);
            y -= 0.5 * size;
            text(line, pad, y, { size, spacing: 0.12, alpha: co * 0.75, shadow: 1 });
            y -= 0.5 * size + 0.9 * rem;
          }
          const from = placeName(f.fromAirport, f.from);
          const to = placeName(f.toAirport, f.to);
          const routeSize = fit(`${from} → ${to}`, (portrait ? (feed ? 2.2 : 2.6) : 3.1) * rem, maxW, 700, FONTS.display);
          y -= 0.55 * routeSize;
          let x = pad;
          x += text(from, x, y, { size: routeSize, weight: 700, family: FONTS.display, alpha: co, shadow: 2 });
          x += 0.3 * routeSize;
          x += text('→', x, y, { size: routeSize, weight: 500, family: FONTS.display, color: accent, alpha: co });
          x += 0.3 * routeSize;
          text(to, x, y, { size: routeSize, weight: 700, family: FONTS.display, alpha: co, shadow: 2 });
          y -= 0.55 * routeSize + 0.7 * rem;
          if (show.counter) {
            const idx = `${String(seg.index + 1).padStart(2, '0')} / ${String(segs.length).padStart(2, '0')}`;
            text(idx, pad, y - 0.45 * rem, { size: 0.9 * rem, weight: 500, family: FONTS.display, color: accent, spacing: 0.3, alpha: co });
            y -= 1.2 * rem;
          }
          boxes.push({ x: 0, y: y - 0.6 * rem, w: pad + maxW + rem, h: cardBottom - y + 1.6 * rem });
        }

        if (show.labels) {
          const lf = Math.min(span(t, seg.start + 0.1, seg.start + 0.5), 1 - span(t, seg.end - 0.3, seg.end));
          // The follow camera is on its way to the arrival airport, so its
          // name shows earlier.
          const toAt = active.flyEnd - (seg.follow ? Math.min(1, dur * 0.4) : 0.25);
          const lt = Math.min(span(t, toAt, toAt + Math.min(0.4, dur * 0.2)), 1 - span(t, seg.end - 0.25, seg.end));
          // Follow camera: the departure name shows once the plane is clear of
          // it, and is gone before the arrival name comes in.
          let left = 1;
          if (seg.follow) {
            const plane = project(arc.curve.getPointAt(fly), camera);
            const home = project(arc.curve.getPointAt(0), camera);
            left = clamp01((Math.hypot(plane.x - home.x, plane.y - home.y) / rem - 3) / 2) * (1 - span(t, toAt - Math.min(0.3, dur * 0.15), toAt));
          }
          const onDark = look.lightLabels ? { color: '#f4f7fb', shade: '0,0,0' } : {};
          for (const [pos, ap, code, o] of [
            [arc.curve.getPointAt(0), f.fromAirport, f.from, lf * left],
            [arc.curve.getPointAt(1), f.toAirport, f.to, lt],
          ]) {
            if (o <= 0) continue;
            const p = project(pos, camera);
            if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) continue; // airport is out of the picture
            const a = o * clamp01(p.facing * 4);
            const name = ap.city || ap.name;
            // Measure first: the label goes right of the airport, or left of
            // it near the frame edge, and is skipped where text already sits.
            ctx.font = `500 ${1.15 * rem}px ${FONTS.display}`;
            const nameW = measure(name, 1.15 * rem);
            ctx.font = `400 ${0.8 * rem}px ${FONTS.body}`;
            const codeW = show.codes ? 0.6 * rem + measure(code, 0.8 * rem, 0.2) : 0;
            const w = nameW + codeW;
            let x = p.x + 1.1 * rem;
            // Following the plane, sliding along the edge looks calmer than
            // jumping to the other side.
            if (x + w > W - pad) x = seg.follow ? W - pad - w : p.x - 1.1 * rem - w;
            // It also keeps names on the side of the airport the plane is not
            // using: below when it leaves northward or arrives from the north.
            let ly = p.y;
            if (seg.follow) {
              const arriving = ap === f.toAirport;
              const beside = arc.curve.getPointAt(arriving ? 0.9 : 0.1).normalize().y;
              ly += (beside >= pos.clone().normalize().y ? 4 : -4) * rem;
            }
            if (hits(x, ly - 0.8 * rem, w, 1.6 * rem)) continue;
            text(name, x, ly, { ...onDark, size: 1.15 * rem, weight: 500, family: FONTS.display, alpha: a, shadow: 1 });
            if (show.codes) text(code, x + nameW + 0.6 * rem, ly, { size: 0.8 * rem, spacing: 0.2, color: accent, ...onDark, alpha: a, shadow: 1 });
          }
        }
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
        if (show.title) text(title.toUpperCase(), W / 2, cy - 5.6 * rem + dy * rem, { size: rem, weight: 700, family: FONTS.display, color: accent, spacing: 0.5, align: 'center', alpha: o });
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
          [o, dy] = enterExit(t, o0 + 2.2, end, 0.8);
          const fy = cy + 2.4 * rem + rows.length * 5.4 * rem + 1.6 * rem;
          if (useLogo) {
            // "MADE WITH" followed by the logo, centered as one line.
            const size = 0.75 * rem;
            ctx.font = `400 ${size}px ${FONTS.body}`;
            const tw = measure('MADE WITH', size, 0.45);
            const lh = 1.5 * rem;
            const gap = 0.8 * rem;
            const x0 = W / 2 - (tw + gap + lh * LOGO_ASPECT.full) / 2;
            text('MADE WITH', x0, fy + dy * rem, { size, spacing: 0.45, alpha: o * 0.55 });
            brand(x0 + tw + gap, fy + dy * rem, lh, { alpha: o * 0.85 });
          } else {
            text('MADE WITH FLYBY', W / 2, fy + dy * rem, { size: 0.8 * rem, spacing: 0.45, align: 'center', alpha: o * 0.45 });
          }
        }
      }
    },
  };
}
