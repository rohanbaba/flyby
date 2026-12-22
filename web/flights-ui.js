// Adding flights by hand: two airport boxes, a date, and the list of flights
// added so far. Made to be fast for many flights in a row: after each one,
// the next starts where the last one landed.
import { makeFlight } from '../src/ingest/flights.js';
import { searchAirports } from '../src/ingest/search.js';

const $ = (id) => document.getElementById(id);
const SHORT = 5; // flights listed before "Show all"

const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const niceDate = (ymd) => new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const placeName = (code, a) => `${a.city || a.name} (${code})`;

// airports(): the airport list. flights(): your flights. change(list, opts):
// called with the new list after every edit.
export function setupFlights({ airports, flights, change }) {
  const from = $('addFrom');
  const to = $('addTo');
  const list = $('places');
  const picked = new Map([[from, ''], [to, '']]); // the airport code in each box
  let open = null; // the box whose suggestions show
  let hits = [];
  let active = 0;
  let editing = null; // the flight being changed
  let last = null; // the flight just added, for "Add return"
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

  // On a phone the keyboard needs the room: while typing here, the preview
  // stops sticking to the top and the form moves up in its place.
  const form = $('addForm');
  const typing = () => form.contains(document.activeElement) && document.activeElement.type === 'text';
  form.addEventListener('focusin', () => {
    if (!typing() || document.body.classList.contains('typing')) return;
    document.body.classList.add('typing');
    if (matchMedia('(max-width: 860px)').matches) form.scrollIntoView({ block: 'start' });
  });
  form.addEventListener('focusout', () => setTimeout(() => {
    if (!typing()) document.body.classList.remove('typing');
  }, 200));

  $('swapBtn').addEventListener('click', () => {
    const [a, b] = [picked.get(from), picked.get(to)];
    setPlace(from, b);
    setPlace(to, a);
    close();
  });

  // ---- adding and changing ----
  function note(text, bad = false, action) {
    const n = $('addNote');
    n.hidden = !text;
    n.className = bad ? 'note err' : 'note';
    n.replaceChildren(text);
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

  function put(rec, replacing) {
    const made = makeFlight(rec, airports());
    if (made.error) {
      note(made.error === 'same origin and destination' ? 'From and To are the same airport.' : `Sorry, ${made.error}.`, true);
      return null;
    }
    const all = flights().map((f) => (f === replacing ? made.flight : f));
    if (!replacing) all.push(made.flight);
    all.sort((x, y) => x.date.localeCompare(y.date));
    undo = null;
    change(all, { show: made.flight });
    return made.flight;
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
    if (!date) {
      note('Pick the date you flew.', true);
      $('addDate').focus();
      return;
    }
    const number = $('addFlight').value.trim();
    const rec = { date, from: picked.get(from), to: picked.get(to), flight: number };
    // Changing a flight keeps the details this form has no box for.
    if (editing) {
      rec.trip = editing.trip;
      rec.aircraft = editing.aircraft;
      if (number === editing.flight) Object.assign(rec, { airline: editing.airline, airlineCode: editing.airlineCode });
    }
    const was = editing;
    const f = put(rec, editing);
    if (!f) return;
    editing = null;
    last = was ? null : f;
    note(`${was ? 'Saved' : 'Added'} ${f.fromAirport.city || f.from} to ${f.toAirport.city || f.to}, ${niceDate(f.date)}.`);
    // Next flight: leaves from where this one landed.
    setPlace(from, f.to);
    setPlace(to, '');
    $('addFlight').value = '';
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
    // Same day as the outbound flight unless another date was picked since.
    const f = put({ date: $('addDate').value || last.date, from: last.to, to: last.from });
    if (!f) return;
    last = null;
    note(`Added ${f.fromAirport.city || f.from} to ${f.toAirport.city || f.to}, ${niceDate(f.date)}. Tap it below to change the date.`);
    setPlace(from, f.to);
    setPlace(to, '');
    showForm();
  });

  function stopEditing() {
    editing = null;
    setPlace(from, '');
    setPlace(to, '');
    $('addFlight').value = '';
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
    $('addForm').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
    if (confirm(`Delete ${n === 1 ? 'your flight' : `all ${n} flights`} from this device?`)) remove([...flights()], 'All flights deleted.');
  });

  // ---- the list ----
  function render(all) {
    $('mine').hidden = !all.length;
    $('mineCount').textContent = `${all.length} ${all.length === 1 ? 'flight' : 'flights'}`;
    const newest = [...all].reverse();
    const shown = showAll ? newest : newest.slice(0, SHORT);
    if (editing && !shown.includes(editing) && all.includes(editing)) shown.push(editing);
    // Built as elements, never from HTML: the text comes from the user's file.
    $('mineList').replaceChildren(...shown.map((f) => {
      const li = el('li', f === editing ? 'on' : '');
      const main = el('button', 'flight');
      main.type = 'button';
      main.setAttribute('aria-label', `Change ${f.from} to ${f.to}, ${niceDate(f.date)}`);
      main.append(el('b', '', `${f.from} → ${f.to}`), el('span', '', [niceDate(f.date), f.flight].filter(Boolean).join('  ·  ')));
      main.addEventListener('click', () => edit(f));
      const x = el('button', 'x', '×');
      x.type = 'button';
      x.setAttribute('aria-label', `Delete ${f.from} to ${f.to}, ${niceDate(f.date)}`);
      x.addEventListener('click', () => remove([f], `Deleted ${f.from} to ${f.to}.`));
      li.append(main, x);
      return li;
    }));
    $('moreBtn').hidden = all.length <= SHORT;
    $('moreBtn').textContent = showAll ? 'Show fewer' : `Show all ${all.length}`;
  }
  $('moreBtn').addEventListener('click', () => {
    showAll = !showAll;
    render(flights());
  });

  $('addDate').value = today();
  showForm();
  return { render };
}
