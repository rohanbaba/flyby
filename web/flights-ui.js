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
    if (none) list.append(el('p', 'note', 'No airport found. Try the city or the 3-letter code.'));
    list.hidden = !hits.length && !none;
    mark();
  }

  function mark() {
    [...list.children].forEach((row, i) => row.setAttribute('aria-selected', i === active));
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
        if (best) setPlace(input, best.code);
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
    const moves = !replacing || (made.flight.date && made.flight.date !== replacing.date);
    const all = moves
      ? placeFlight(flights().filter((f) => f !== replacing), made.flight, latest)
      : flights().map((f) => (f === replacing ? made.flight : f));
    if (!replacing || latest === replacing) latest = made.flight;
    undo = null;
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
      if (best) setPlace(input, best.code);
      else {
        input.classList.add('bad');
        note(input.value.trim() ? `No airport found for "${input.value.trim()}".` : input === from ? 'Where did you fly from?' : 'Where did you fly to?', true);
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
    change(before.filter((f) => !gone.includes(f)));
    undo = before;
    showForm();
    note(text, false, { label: 'Undo', run: () => {
      if (undo) change(undo);
      undo = null;
      note('');
    } });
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
      grip.addEventListener('pointerdown', (e) => drag(e, li));
      const main = el('button', 'flight');
      main.type = 'button';
      main.setAttribute('aria-label', `Change flight ${i + 1}, ${name}`);
      main.append(el('b', '', `${city(f, 'from')} → ${city(f, 'to')}`), el('span', '', [`${f.from} → ${f.to}`, niceDate(f.date), f.flight].filter(Boolean).join('  ·  ')));
      main.addEventListener('click', () => edit(f));
      const button = (className, sign, label, run) => {
        const b = el('button', className, sign);
        b.type = 'button';
        b.setAttribute('aria-label', `${label} ${name}`);
        b.addEventListener('click', run);
        return b;
      };
      const up = button('x up', '↑', 'Move up', () => step(f, -1, 'up'));
      const down = button('x down', '↓', 'Move down', () => step(f, 1, 'down'));
      up.disabled = i === 0;
      down.disabled = i === all.length - 1;
      li.append(grip, main, up, down, button('x', '×', 'Delete', () => remove([f], `Deleted ${name}.`)));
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

  // Dragging by the number. The row moves through the list as the finger
  // does, and the page scrolls along near its edges.
  function drag(e, li) {
    if (e.button) return;
    e.preventDefault();
    const list = $('mineList');
    const grip = e.currentTarget;
    const before = [...list.children];
    let y = e.clientY;
    let live = true;
    grip.setPointerCapture(e.pointerId);
    li.classList.add('moving');
    haptic('press');
    const box = $('controls');
    // The others move around it: taking the row itself out would end the drag.
    const place = () => {
      const was = li.previousElementSibling;
      for (let n = li.previousElementSibling; n && y < n.getBoundingClientRect().top + n.offsetHeight / 2; n = li.previousElementSibling) li.after(n);
      for (let n = li.nextElementSibling; n && y > n.getBoundingClientRect().top + n.offsetHeight / 2; n = li.nextElementSibling) li.before(n);
      if (li.previousElementSibling !== was) haptic('select');
    };
    const tick = () => {
      if (!live) return;
      const { top, bottom } = box.getBoundingClientRect();
      const by = y < top + 36 ? -7 : y > bottom - 36 ? 7 : 0;
      const r = list.getBoundingClientRect();
      if ((by < 0 && r.top < top + 36) || (by > 0 && r.bottom > bottom - 36)) box.scrollTop += by;
      place();
      requestAnimationFrame(tick);
    };
    const moved = (ev) => { y = ev.clientY; };
    const end = (ev) => {
      if (!live) return;
      live = false;
      grip.removeEventListener('pointermove', moved);
      li.classList.remove('moving');
      if (ev.type === 'pointercancel') {
        list.replaceChildren(...before);
        return;
      }
      place();
      const next = li.nextElementSibling?.flight;
      const rest = flights().filter((x) => x !== li.flight);
      const to = next ? rest.indexOf(next) : rest.length;
      if (to !== flights().indexOf(li.flight)) move(li.flight, to);
    };
    grip.addEventListener('pointermove', moved);
    grip.addEventListener('pointerup', end, { once: true });
    grip.addEventListener('pointercancel', end, { once: true });
    requestAnimationFrame(tick);
  }

  $('sortBtn').addEventListener('click', () => {
    const was = flights();
    change(sortByDate(was), { wait: 300 });
    undo = was;
    note('Sorted by date.', false, { label: 'Undo', run: () => {
      if (undo) change(undo);
      undo = null;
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
