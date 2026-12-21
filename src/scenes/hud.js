// On-screen text: title, flight cards, running stats, city labels and the
// closing summary. Every value is set from the current time only.
import * as THREE from 'three';
import { span, ease, clamp01 } from './geo.js';

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const cityName = (ap) => ap.city || ap.name;

function el(parent, cls, html = '') {
  const e = document.createElement('div');
  e.className = cls;
  e.innerHTML = html;
  parent.appendChild(e);
  return e;
}

// Fade + rise in, fade out. Returns [opacity, translateY in rem].
function enterExit(t, start, end, inDur = 0.5, outDur = 0.4) {
  const a = ease.outCubic(span(t, start, start + inDur));
  const b = 1 - span(t, end - outDur, end);
  return [Math.min(a, b), (1 - a) * 0.8];
}

const show = (e, o, y = 0) => {
  e.style.opacity = o.toFixed(3);
  e.style.transform = `translateY(${y.toFixed(3)}rem)`;
};

export function createHud(root, config, look) {
  const { flights, timeline, summary, title, subtitle } = config;
  root.style.setProperty('--accent', look.accent);

  el(root, 'vignette');
  const brand = el(root, 'brand', `<span class="mark">FLYBY</span><span class="title">${title}</span>`);

  const intro = el(root, 'intro');
  intro.innerHTML = `
    <div class="kicker">FLYBY</div>
    <div class="big">${title}</div>
    <div class="sub">${subtitle}</div>`;

  const card = el(root, 'card');
  const cardIndex = el(card, 'index');
  const cardRoute = el(card, 'route');
  const cardMeta = el(card, 'meta');
  const cardBar = el(el(card, 'bar'), 'fill');

  const stats = el(root, 'stats');
  const statKm = el(stats, 'stat', '<b>0</b><span>KM FLOWN</span>').querySelector('b');
  const statFlights = el(stats, 'stat', '<b>0</b><span>FLIGHTS</span>').querySelector('b');
  const statCountries = el(stats, 'stat', '<b>0</b><span>COUNTRIES</span>').querySelector('b');

  const labelFrom = el(root, 'label');
  const labelTo = el(root, 'label');

  const outro = el(root, 'outro');
  const around = summary.aroundEarth;
  const items = [
    [fmt(summary.flights), 'flights'],
    [fmt(summary.km), 'kilometres'],
    [fmt(summary.hours), 'hours in the air'],
    [fmt(summary.countries), summary.countries === 1 ? 'country' : 'countries'],
    [fmt(summary.airports), 'airports'],
  ];
  outro.innerHTML = `
    <div class="kicker">${title}</div>
    <div class="headline">${around >= 1 ? `${around.toFixed(1)}× around the Earth` : `${Math.round(around * 100)}% of the way around the Earth`}</div>
    <div class="grid">${items.map(([v, k]) => `<div class="item"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
    <div class="footer">made with flyby</div>`;
  const outroItems = [...outro.querySelectorAll('.item')];
  const outroHeadline = outro.querySelector('.headline');
  const outroKicker = outro.querySelector('.kicker');
  const outroFooter = outro.querySelector('.footer');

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

  function placeLabel(label, ap, camera, opacity, w, h) {
    // Project the airport position to screen space.
    const p = new THREE.Vector3().copy(ap.pos);
    const facing = p.clone().normalize().dot(camera.position.clone().sub(p).normalize());
    p.project(camera);
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
    label.style.opacity = (opacity * clamp01(facing * 4)).toFixed(3);
  }

  return {
    update(t, active, camera) {
      const w = root.clientWidth;
      const h = root.clientHeight;

      // Opening title.
      const [io, iy] = enterExit(t, 0.4, timeline.intro + 0.2, 0.9, 0.6);
      show(intro, io, iy);

      // Corner brand and stats live during the flights.
      const live = Math.min(span(t, timeline.intro - 0.2, timeline.intro + 0.6), 1 - span(t, timeline.flightsEnd, timeline.flightsEnd + 0.6));
      show(brand, live);
      show(stats, live);

      // Running totals count up while each plane is in the air.
      let kmNow = 0;
      let flightsNow = 0;
      let countriesNow = 0;
      segs.forEach((seg, i) => {
        const dur = seg.end - seg.start;
        const p = ease.inOutSine(span(t, seg.start + Math.min(dur * 0.22, 0.8), seg.end - Math.min(dur * 0.12, 0.35)));
        if (p >= 1) {
          kmNow = cumKm[i];
          flightsNow = i + 1;
          countriesNow = cumCountries[i];
        } else if (p > 0) {
          kmNow = (cumKm[i - 1] || 0) + flights[i].km * p;
          countriesNow = cumCountries[i - 1] || 0;
        }
      });
      statKm.textContent = fmt(kmNow);
      statFlights.textContent = fmt(flightsNow);
      statCountries.textContent = fmt(countriesNow);

      // Flight card + city labels for the flight on screen.
      if (active) {
        const { arc, seg, fly } = active;
        const f = arc.f;
        cardIndex.textContent = `${String(seg.index + 1).padStart(2, '0')} / ${String(segs.length).padStart(2, '0')}`;
        cardRoute.innerHTML = `${cityName(f.fromAirport)}<i>→</i>${cityName(f.toAirport)}`;
        const bits = [`${f.from} → ${f.to}`, `${fmt(f.km)} km`, [f.airline, f.flight].filter(Boolean).join(' ')].filter(Boolean);
        cardMeta.textContent = bits.join('   ·   ');
        cardBar.style.width = `${(fly * 100).toFixed(2)}%`;
        const dur = seg.end - seg.start;
        const [co, cy] = enterExit(t, seg.start + 0.05, seg.end, Math.min(0.45, dur * 0.3), Math.min(0.3, dur * 0.2));
        show(card, co, cy);

        labelFrom.innerHTML = `<b>${cityName(f.fromAirport)}</b><span>${f.from}</span>`;
        labelTo.innerHTML = `<b>${cityName(f.toAirport)}</b><span>${f.to}</span>`;
        const lf = Math.min(span(t, seg.start + 0.1, seg.start + 0.5), 1 - span(t, seg.end - 0.3, seg.end));
        const lt = Math.min(span(t, active.flyEnd - 0.25, active.flyEnd + 0.15), 1 - span(t, seg.end - 0.25, seg.end));
        placeLabel(labelFrom, { pos: arc.curve.getPointAt(0) }, camera, lf, w, h);
        placeLabel(labelTo, { pos: arc.curve.getPointAt(1) }, camera, lt, w, h);
      } else {
        show(card, 0);
        labelFrom.style.opacity = 0;
        labelTo.style.opacity = 0;
      }

      // Closing summary, revealed piece by piece.
      const o0 = timeline.flightsEnd + 0.6;
      show(outroKicker, ...enterExit(t, o0, timeline.duration + 1, 0.7));
      show(outroHeadline, ...enterExit(t, o0 + 0.35, timeline.duration + 1, 0.8));
      outroItems.forEach((it, i) => show(it, ...enterExit(t, o0 + 1.0 + i * 0.18, timeline.duration + 1, 0.6)));
      show(outroFooter, ...enterExit(t, o0 + 2.2, timeline.duration + 1, 0.8));
      outro.style.opacity = t > timeline.flightsEnd ? 1 : 0;
      // Fade to black at the very end.
      root.querySelector('.vignette').style.setProperty('--fade', span(t, timeline.duration - 0.8, timeline.duration).toFixed(3));
    },
  };
}
