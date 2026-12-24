// The tour: a light moves from button to button on the real screen and says
// what each one does. Offered on the first screen, and always in Settings.
import { closeDialog } from './dialog.js';
import { $ } from './state.js';

const tab = (name) => () => document.querySelector(`#tabs [data-tab=${name}]`);
const STEPS = [
  [() => $('frame'), 'Your video', 'Everything you change shows here at once. Tap it to play or pause.'],
  [tab('flights'), 'Flights', 'Add trips by city, or import them from Flighty.'],
  [tab('look'), 'Look', 'Satellite, terrain or neon, and all the colors.'],
  [tab('motion'), 'Motion', 'The camera, the speed and how long the video is.'],
  [tab('text'), 'Text', 'Choose what is written in the video.'],
  [tab('size'), 'Size', 'Reel, post, square or YouTube.'],
  [() => $('igBtn'), 'Instagram view', 'Shows what Instagram will cover with its own buttons.'],
  [() => $('exportBtn'), 'Create', 'Change as much as you like first. Then this makes the video to save or share.'],
  [() => $('settingsBtn'), 'Settings', 'Light or dark, and this tour again.'],
];

let steps = [];
let at = 0;

function show(i) {
  at = i;
  const [target, title, text] = steps[at];
  const r = target().getBoundingClientRect();
  const round = parseFloat(getComputedStyle(target()).borderTopLeftRadius) || 0;
  // A little room around small buttons, kept on the screen.
  const room = target() === $('frame') ? 5 : 6;
  const left = Math.max(4, r.left - room);
  const top = Math.max(4, r.top - room);
  const right = Math.min(innerWidth - 4, r.right + room);
  const bottom = Math.min(innerHeight - 4, r.bottom + room);
  Object.assign($('tourLight').style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px`, borderRadius: `${Math.max(14, round + room)}px` });
  $('tourTitle').textContent = title;
  $('tourText').textContent = text;
  $('tourCount').textContent = `${at + 1} / ${steps.length}`;
  $('tourBack').hidden = !at;
  $('tourNext').textContent = at === steps.length - 1 ? 'Done' : 'Next';
  // The words go where there is room: under it, over it, or on the video.
  const card = $('tourCard');
  const [w, h] = [card.offsetWidth, card.offsetHeight];
  const middle = (left + right) / 2;
  const x = Math.min(innerWidth - w - 14, Math.max(14, middle - w / 2));
  const place = innerHeight - bottom > h + 40 ? 'under' : top > h + 40 ? 'over' : 'on';
  const y = { under: bottom + 16, over: top - h - 16, on: bottom - h - 18 }[place];
  card.dataset.place = place;
  card.style.transform = `translate(${x}px, ${y}px)`;
  card.style.setProperty('--tip', `${Math.min(w - 26, Math.max(26, middle - x))}px`);
}

export function openTour() {
  const box = $('tour');
  if (box.open) return;
  steps = STEPS.filter(([target]) => target()?.getBoundingClientRect().width);
  box.classList.add('fresh'); // starts in place, without gliding there
  box.showModal();
  show(0);
  void box.offsetWidth;
  box.classList.remove('fresh');
}

const next = () => (at < steps.length - 1 ? show(at + 1) : closeDialog($('tour')));

export function setupTour() {
  $('tourNext').addEventListener('click', next);
  $('tourVeil').addEventListener('click', next);
  $('tourBack').addEventListener('click', () => show(at - 1));
  $('tourSkip').addEventListener('click', () => closeDialog($('tour')));
  $('tour').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') next();
    if (e.key === 'ArrowLeft' && at) show(at - 1);
  });
  addEventListener('resize', () => $('tour').open && show(at));
}
