// The first screen. Shown once, on phones, over the real globe. No account:
// straight to flights.
import { logoSvg } from '../src/scenes/brand.js';
import { calm } from './motion.js';
import * as platform from './platform.js';
import { fitStage } from './preview.js';
import { PHONE } from './sheet.js';
import { $, state } from './state.js';
import * as store from './store.js';
import { pageTheme } from './theme.js';

export const welcoming = () => !$('welcome').hidden && !$('welcome').classList.contains('leaving');

export function openWelcome() {
  if (store.welcomed() || !PHONE.matches) return;
  if (state.mine.length) { // not new here
    $('startAdd').textContent = 'Continue';
    $('startImport').hidden = true;
  }
  $('welcomeLogo').innerHTML = logoSvg('full');
  $('welcome').hidden = false;
  document.body.classList.add('welcoming');
  document.querySelector('.layout').inert = document.querySelector('.top').inert = true; // only the first screen can be reached
  platform.barsFor?.('dark'); // white clock and battery over the dark globe
}

export function leaveWelcome() {
  if (!welcoming()) return false;
  store.setWelcomed();
  state.t = 0; // the video starts, with the globe it already shows
  // The globe behind shrinks into its place as the video.
  const frame = $('frame');
  const a = frame.getBoundingClientRect();
  document.body.classList.remove('welcoming');
  document.querySelector('.layout').inert = document.querySelector('.top').inert = false;
  const b = frame.getBoundingClientRect();
  fitStage();
  if (!calm() && b.width) {
    frame.animate([
      { transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})` },
      { transform: 'none' },
    ], { duration: 620, easing: 'cubic-bezier(.22,.9,.24,1)' });
  }
  $('welcome').classList.add('leaving');
  setTimeout(() => ($('welcome').hidden = true), calm() ? 0 : 320);
  platform.barsFor?.(pageTheme());
  return true;
}
