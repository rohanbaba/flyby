// Adding flights by hand: two airport boxes, an optional date, and the list of
// flights, which plays from top to bottom and can be put in any order. Made to
// be fast for many flights in a row: the next starts where the last one landed.
import { inDateOrder, makeFlight, placeFlight, sortByDate } from '../src/ingest/flights.js';
import { searchAirports } from '../src/ingest/search.js';
import { ask } from './dialog.js';
import { SPRING, animate, calm } from './motion.js';

const $ = (id) => document.getElementById(id);
const SHORT = 8; // flights listed before "Show all"

const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};
const icon = (d) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
  svg.firstChild.setAttribute('d', d);
  return svg;
};
const niceDate = (ymd) => ymd && new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const placeName = (code, a) => `${a.city || a.name} (${code})`;

// airports(): the airport list. flights(): your flights. change(list, opts):
// called with the new list after every edit.
export function setupFlights({ airports, flights, change, haptic = () => {} }) {
  const from = $('addFrom');
  const to = $('addTo');
  const list = $('places');
  const picked = new Map([[from, ''], [to, '']]); // the airport code in each box
  let open = null; // the box whose suggestions show
  let hits = [];
  let active = 0;
  let editing = null; // the flight being changed
  let last = null; // the flight just added, for "Add return"
  let latest = null; // the flight added most recently: one without a date goes after it
  let undo = null;
  let showAll = false;
  let quiet = false; // focus a box without opening its suggestions

  // ---- airport boxes ----
  function setPlace(input, code) {
    picked.set(input, code);
    input.value = code ? placeName(code, airports()[code]) : '';
    input.classList.remove('bad');
  }

  // With nothing typed yet, offer the airports you use most.
  function frequent(input) {
    const count = new Map();
    for (const f of flights()) for (const c of [f.from, f.to]) count.set(c, (count.get(c) || 0) + 1);
    const other = picked.get(input === from ? to : from);
    return [...count].filter(([c]) => c !== other).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([code]) => ({ code, airport: airports()[code] }));
  }

  function suggest(input) {
    if (!airports()) return;
    open = input;
    hits = input.value.trim() && !picked.get(input) ? searchAirports(airports(), input.value) : frequent(input);
    active = 0;
    const none = !hits.length && input.value.trim() && !picked.get(input);
    list.replaceChildren(...hits.map(({ code, airport }, i) => {
      const row = el('button', '');
      row.type = 'button';
      row.id = `place-${i}`;
      row.setAttribute('role', 'option');
      row.tabIndex = -1;
      const words = el('span');
      words.append(el('b', '', airport.city || airport.name), el('small', '', `${airport.name}, ${airport.country}`));
      row.append(el('code', '', code), words);
      row.addEventListener('click', () => choose(i));
      return row;
    }));
    if (hits[0]?.guess) list.prepend(el('p', 'note', 'Did you mean:'));
    if (none) list.append(el('p', 'note', 'No airport found. Try a bigger city nearby, or the 3-letter code.'));
    list.hidden = !hits.length && !none;
    mark();
  }

  function mark() {
    list.querySelectorAll('button').forEach((row, i) => row.setAttribute('aria-selected', i === active));
    for (const input of [from, to]) {
      const on = input === open && !list.hidden;
      input.setAttribute('aria-expanded', on);
      if (on && hits.length) input.setAttribute('aria-activedescendant', `place-${active}`);
      else input.removeAttribute('aria-activedescendant');
    }
  }

  function close() {
    open = null;
    list.hidden = true;
    mark();
  }

  // Takes a suggestion and moves on to whatever is still empty.
  function choose(i) {
    const input = open;
    if (!input || !hits[i]) return;
    setPlace(input, hits[i].code);
    close();
    if (input === from && !picked.get(to)) to.focus();
    else if (input === to && !picked.get(from)) from.focus();
    else $('addBtn').focus({ preventScroll: true }); // Enter again adds it
    showForm();
  }

  for (const input of [from, to]) {
    input.addEventListener('focus', () => {
      input.select();
      if (!quiet) suggest(input);
    });
    input.addEventListener('click', () => {
      if (list.hidden) suggest(input);
    });
    input.addEventListener('input', () => {
      picked.set(input, '');
      input.classList.remove('bad');
      if ($('addNote').classList.contains('err')) note('');
      suggest(input);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!hits.length) return;
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
        mark();
      } else if (e.key === 'Escape') close();
      else if (e.key === 'Enter' && !picked.get(input)) {
        e.preventDefault(); // choosing an airport never adds the flight
        if (input.value.trim()) choose(active);
      }
    });
    // Leaving the box takes the best match, so typing "bom" and tapping the
    // next field is enough. Pressing a suggestion keeps the focus here.
    input.addEventListener('blur', () => {
      if (!picked.get(input) && input.value.trim()) {
        const best = searchAirports(airports(), input.value, 1)[0];
        if (best && !best.guess) setPlace(input, best.code);
      }
      if (open === input) close();
    });
  }
  list.addEventListener('pointerdown', (e) => e.preventDefault());
  list.addEventListener('mousedown', (e) => e.preventDefault());

  $('swapBtn').addEventListener('click', () => {
    const [a, b] = [picked.get(from), picked.get(to)];
    setPlace(from, b);
    setPlace(to, a);
    close();
    animate($('swapBtn').querySelector('svg'), [{ transform: 'rotate(-180deg)' }, { transform: 'none' }], { duration: 420, easing: SPRING });
    animate(from, [{ transform: 'translateX(28px)', opacity: 0.2 }, { transform: 'none', opacity: 1 }]);
    animate(to, [{ transform: 'translateX(-28px)', opacity: 0.2 }, { transform: 'none', opacity: 1 }]);
  });

  // ---- adding and changing ----
  function note(text, bad = false, action) {
    const n = $('addNote');
    n.hidden = !text;
    n.className = bad ? 'note err' : 'note';
    n.replaceChildren(text);
    if (text) animate(n, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 220 });
    if (action) {
      const b = el('button', 'link', action.label);
      b.type = 'button';
      b.addEventListener('click', action.run);
      n.append(' ', b);
    }
  }

  function showForm() {
    $('addBtn').textContent = editing ? 'Save changes' : 'Add flight';
    $('cancelEdit').hidden = !editing;
    $('addForm').classList.toggle('changing', !!editing);
    $('editing').hidden = !editing;
    if (editing) $('editing').textContent = `Changing flight ${flights().indexOf(editing) + 1}: ${city(editing, 'from')} to ${city(editing, 'to')}`;
    $('returnBtn').hidden = !!editing || !last;
  }

  const city = (f, end) => f[`${end}Airport`].city || f[end];
  const told = (what, f) => `${what} ${city(f, 'from')} to ${city(f, 'to')} as flight ${flights().indexOf(f) + 1} of ${flights().length}.`;

  function put(rec, replacing) {
    const made = makeFlight(rec, airports());
    if (made.error) {
      note(made.error === 'same origin and destination' ? 'From and To are the same airport.' : `Sorry, ${made.error}.`, true);
      return null;
    }
    // A changed flight keeps its place, unless it got another date.
    const moves = !replacing || !flights().includes(replacing) || (made.flight.date && made.flight.date !== replacing.date);
    const all = moves
      ? placeFlight(flights().filter((f) => f !== replacing), made.flight, latest)
      : flights().map((f) => (f === replacing ? made.flight : f));
    if (!replacing || latest === replacing) latest = made.flight;
    change(all, { show: made.flight });
    return made.flight;
  }

  // A small plane crosses the button when a flight is added.
  function takeOff(button) {
    if (calm()) return;
    const plane = el('i', 'plane');
    button.append(plane);
    plane.animate([
      { transform: 'translateX(0) translateY(8px) rotate(4deg)', opacity: 0 },
      { opacity: 1, offset: 0.2 },
      { opacity: 1, offset: 0.7 },
      { transform: `translateX(${button.offsetWidth - 20}px) translateY(-14px) rotate(-12deg)`, opacity: 0 },
    ], { duration: 720, easing: 'cubic-bezier(.45,.05,.4,1)' }).onfinish = () => plane.remove();
  }

  $('addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    for (const input of [from, to]) {
      if (picked.get(input)) continue;
      const best = input.value.trim() && searchAirports(airports(), input.value, 1)[0];
      if (best && !best.guess) setPlace(input, best.code);
      else {
        input.classList.add('bad');
        note(best ? `No airport found for "${input.value.trim()}". Did you mean ${best.airport.city}?` : input.value.trim() ? `No airport found for "${input.value.trim()}".` : input === from ? 'Where did you fly from?' : 'Where did you fly to?', true);
        input.focus();
        return;
      }
    }
    const date = $('addDate').value;
    const number = $('addFlight').value.trim();
    const rec = { date, from: picked.get(from), to: picked.get(to), flight: number };
    // Changing a flight keeps the details this form has no box for.
    if (editing) {
      rec.id = editing.id;
      rec.trip = editing.trip;
      rec.aircraft = editing.aircraft;
      if (number === editing.flight) Object.assign(rec, { airline: editing.airline, airlineCode: editing.airlineCode });
    }
    const was = editing;
    const f = put(rec, editing);
    if (!f) return;
    editing = null;
    last = was ? null : f;
    note(told(was ? 'Saved' : 'Added', f));
    if (!was) takeOff($('addBtn'));
    // Next flight: leaves from where this one landed.
    setPlace(from, f.to);
    setPlace(to, '');
    $('addDate').value = $('addFlight').value = '';
    showForm();
    if (was) document.activeElement?.blur();
    else {
      // Ready for the next one, without covering "Add return".
      quiet = true;
      to.focus({ preventScroll: true });
      quiet = false;
    }
  });

  $('returnBtn').addEventListener('click', () => {
    if (!last) return;
    const f = put({ date: $('addDate').value, from: last.to, to: last.from });
    if (!f) return;
    last = null;
    note(told('Added', f));
    takeOff($('addBtn'));
    $('addDate').value = '';
    setPlace(from, f.to);
    setPlace(to, '');
    showForm();
  });

  function stopEditing() {
    editing = null;
    setPlace(from, '');
    setPlace(to, '');
    $('addDate').value = $('addFlight').value = '';
    note('');
    showForm();
    render(flights());
  }
  $('cancelEdit').addEventListener('click', stopEditing);

  function edit(f) {
    editing = f;
    setPlace(from, f.from);
    setPlace(to, f.to);
    $('addDate').value = f.date;
    $('addFlight').value = f.flight;
    note('');
    showForm();
    render(flights());
    $('controls').scrollTo({ top: 0, behavior: 'smooth' });
  }

  function remove(gone, text) {
    const before = flights();
    if (editing && gone.includes(editing)) stopEditing();
    if (gone.includes(last)) last = null;
    const left = before.filter((f) => !gone.includes(f));
    change(left, { forget: !left.length });
    undo = { list: before, from: flights() };
    showForm();
    note(text, false, { label: 'Undo', run: () => {
      if (undo) change(undo.list);
      note('');
    } });
    // The button that was used is gone: the keyboard goes on from Undo.
    $('addNote').querySelector('button').focus({ preventScroll: true });
  }
  $('clearBtn').addEventListener('click', () => {
    const n = flights().length;
    ask(`Delete ${n === 1 ? 'your flight' : `all ${n} flights`} from this device?`, { yes: 'Delete', no: 'Cancel', danger: true })
      .then((yes) => yes && remove([...flights()], 'All flights deleted.'));
  });

  // ---- the list ----
  // Deleted rows slide away while the others close the gap.
  function leave(rows, all) {
    if (calm() || !all.length || rows.length > 3) return;
    for (const li of rows) {
      // A changed flight is a new one to the list: it hasn't left.
      if (all.some((f) => f.id === li.flight.id)) continue;
      const copy = li.cloneNode(true);
      copy.inert = true;
      copy.className = 'leaving';
      copy.style.top = `${li.offsetTop}px`;
      $('mine').append(copy);
      copy.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(-60%)', opacity: 0 }], { duration: 280, easing: 'ease-in' }).onfinish = () => copy.remove();
    }
  }

  function render(all) {
    // Undo belongs to the list it was offered for: after an import, say, it
    // would take the new flights away again.
    if (undo && undo.from !== all) {
      undo = null;
      note('');
    }
    $('mine').hidden = !all.length;
    $('mineCount').textContent = `${all.length} ${all.length === 1 ? 'flight' : 'flights'}`;
    $('sortBtn').hidden = inDateOrder(all);
    const first = showAll ? 0 : Math.max(0, all.length - SHORT);
    const shown = all.slice(first);
    if (editing && !shown.includes(editing) && all.includes(editing)) shown.unshift(editing);
    const was = new Map([...$('mineList').children].map((li) => [li.flight, li.offsetTop]));
    leave([...$('mineList').children].filter((li) => !all.includes(li.flight)), all);
    // Built as elements, never from HTML: the text comes from the user's file.
    $('mineList').replaceChildren(...shown.map((f) => {
      const i = all.indexOf(f);
      const name = `${city(f, 'from')} to ${city(f, 'to')}`;
      const li = el('li', f === editing ? 'on' : '');
      li.flight = f;
      const grip = el('span', 'grip', String(i + 1));
      grip.title = 'Drag to move';
      li.addEventListener('pointerdown', (e) => hold(e, li, grip));
      const main = el('button', 'flight');
      main.type = 'button';
      main.setAttribute('aria-label', `Change flight ${i + 1}, ${name}`);
      main.append(el('b', '', `${city(f, 'from')} → ${city(f, 'to')}`), el('span', '', [`${f.from} → ${f.to}`, niceDate(f.date), f.flight].filter(Boolean).join('  ·  ')));
      main.addEventListener('click', () => edit(f));
      const button = (className, sign, label, run) => {
        const b = el('button', className);
        b.type = 'button';
        b.append(icon(sign));
        b.setAttribute('aria-label', `${label} ${name}`);
        b.addEventListener('click', run);
        return b;
      };
      const up = button('x up', 'm6 14 6-6 6 6', 'Move up', () => step(f, -1, 'up'));
      const down = button('x down', 'm6 10 6 6 6-6', 'Move down', () => step(f, 1, 'down'));
      up.disabled = i === 0;
      down.disabled = i === all.length - 1;
      li.append(grip, main, up, down, button('x', 'm7 7 10 10M17 7 7 17', 'Delete', () => remove([f], `Deleted ${name}.`)));
      return li;
    }));
    // Rows glide to their new places, and new ones light up for a moment.
    if (was.size && !calm()) {
      for (const li of $('mineList').children) {
        const by = was.has(li.flight) ? was.get(li.flight) - li.offsetTop : null;
        if (by === null) {
          li.animate([{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: SPRING });
          li.classList.add('new');
        }
        else if (by) li.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    }
    $('moreBtn').hidden = all.length <= SHORT;
    $('moreBtn').textContent = showAll ? `Show the last ${SHORT} only` : `Show all ${all.length}`;
  }

  // Puts a flight at another place in the list. A short wait before the
  // preview follows, so several taps in a row stay quick.
  function move(f, to) {
    const all = flights().filter((x) => x !== f);
    all.splice(to, 0, f);
    undo = null;
    note('');
    change(all, { wait: 600 });
  }

  function step(f, by, side) {
    const to = flights().indexOf(f) + by;
    if (to < 0 || to >= flights().length) return;
    if (!showAll && to < flights().length - SHORT) showAll = true; // keep it in sight
    move(f, to);
    // The list was drawn again: stay on the same arrow for the next tap.
    const li = [...$('mineList').children].find((x) => x.flight === f);
    const b = li.querySelector(`.${side}`);
    (b.disabled ? li.querySelector('.flight') : b).focus({ preventScroll: true });
    li.scrollIntoView({ block: 'nearest' });
  }

  // A flight is moved by holding it anywhere, or at once by its number. With a
  // mouse, simply dragging is enough. Before that, a finger still scrolls.
  function hold(e, li, grip) {
    if (e.button || e.target.closest('.x') || li.closest('.dragging')) return;
    if (grip.contains(e.target)) return lift(e, li);
    const start = { x: e.clientX, y: e.clientY };
    let now = e;
    const stop = () => {
      clearTimeout(timer);
      for (const [k, f] of [['pointermove', moved], ['pointerup', stop], ['pointercancel', stop]]) removeEventListener(k, f);
      li.classList.remove('held');
    };
    const go = () => {
      stop();
      lift(now, li);
    };
    const moved = (ev) => {
      now = ev;
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return;
      if (e.pointerType === 'mouse') go();
      else stop(); // scrolling
    };
    const timer = setTimeout(go, e.pointerType === 'mouse' ? 1e6 : 260);
    addEventListener('pointermove', moved);
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
    li.classList.add('held');
    return undefined;
  }

  // The row leaves the list and stays under the finger. The others glide out of
  // its way, and the page scrolls along near its edges.
  function lift(e, li) {
    e.preventDefault();
    const list = $('mineList');
    const box = $('controls');
    const before = [...list.children];
    let y = e.clientY;
    let by = 0;
    let live = true;
    const grab = y - li.getBoundingClientRect().top;
    li.classList.remove('held');
    li.classList.add('moving');
    list.classList.add('dragging');
    haptic('press');

    const swap = (n, put) => {
      const was = n.offsetTop;
      put();
      animate(n, [{ transform: `translateY(${was - n.offsetTop}px)` }, { transform: 'none' }], { duration: 240 });
      haptic('select');
    };
    const place = () => {
      const middle = y - grab + li.offsetHeight / 2;
      const top = list.getBoundingClientRect().top - list.offsetTop; // glides don't count here
      const half = (n) => top + n.offsetTop + n.offsetHeight / 2;
      // The others move around it: taking the row itself out would end the drag.
      for (let n = li.previousElementSibling; n && middle < half(n); n = li.previousElementSibling) swap(n, () => li.after(n));
      for (let n = li.nextElementSibling; n && middle > half(n); n = li.nextElementSibling) swap(n, () => li.before(n));
      by = y - grab - (top + li.offsetTop);
      li.style.transform = `translateY(${by}px) scale(1.03)`;
    };
    const tick = () => {
      if (!live) return;
      const { top, bottom } = box.getBoundingClientRect();
      const go = y < top + 44 ? -7 : y > bottom - 44 ? 7 : 0;
      const r = list.getBoundingClientRect();
      if ((go < 0 && r.top < top + 44) || (go > 0 && r.bottom > bottom - 44)) box.scrollTop += go;
      place();
      requestAnimationFrame(tick);
    };
    const moved = (ev) => { y = ev.clientY; };
    const noTap = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    const end = (ev) => {
      if (!live) return;
      if (ev.type !== 'pointercancel') place();
      live = false;
      removeEventListener('pointermove', moved);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      setTimeout(() => removeEventListener('click', noTap, true), 60); // letting go is not a tap
      const from = by;
      li.style.transform = '';
      li.classList.remove('moving');
      list.classList.remove('dragging');
      if (ev.type === 'pointercancel') {
        list.replaceChildren(...before);
        return;
      }
      const next = li.nextElementSibling?.flight;
      const rest = flights().filter((x) => x !== li.flight);
      const to = next ? rest.indexOf(next) : rest.length;
      if (to !== flights().indexOf(li.flight)) move(li.flight, to);
      // It settles into its place.
      const row = [...list.children].find((x) => x.flight === li.flight);
      if (row) animate(row, [{ transform: `translateY(${from}px) scale(1.03)` }, { transform: 'none' }], { duration: 320, easing: SPRING });
      haptic('press');
    };
    addEventListener('pointermove', moved);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    addEventListener('click', noTap, true);
    requestAnimationFrame(tick);
  }

  // No scrolling under a held row. Safari only listens if this was here before
  // the finger came down.
  $('mineList').addEventListener('touchmove', (e) => $('mineList').classList.contains('dragging') && e.preventDefault(), { passive: false });
  $('mineList').addEventListener('contextmenu', (e) => e.preventDefault()); // Android's long press

  $('sortBtn').addEventListener('click', () => {
    const was = flights();
    change(sortByDate(was), { wait: 300 });
    undo = { list: was, from: flights() };
    note('Sorted by date.', false, { label: 'Undo', run: () => {
      if (undo) change(undo.list);
      note('');
    } });
  });
  $('moreBtn').addEventListener('click', () => {
    showAll = !showAll;
    render(flights());
  });

  showForm();
  return { render };
}
