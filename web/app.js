// Flyby web app: pick flights and options, preview live, and record the
// video on this device. Nothing is uploaded anywhere. This file starts the
// parts and connects them; see docs/architecture.md for what each one does.
import { getDuration } from '../src/scenes/main.js';
import { decodeText } from '../src/ingest/csv.js';
import { pageLogo } from '../src/scenes/brand.js';
import { fitChecks, fitLength, saveStyle, setupControls } from './controls.js';
import { ask, closeDialog, setupDialogs } from './dialog.js';
import { changed, closeLast, exportVideo, setupExport, stopExport } from './export.js';
import { setupFlights } from './flights-ui.js';
import { flyover } from './flyover.js';
import { importCsv, loadBaseData, loadFlights, onFlights, setMine } from './library.js';
import { calm, shapeShift } from './motion.js';
// The phone app swaps this file for app/platform.js (see scripts/build-web.mjs).
import * as platform from './platform.js';
import { draw, hooks, setPlaying, settled, showBuildError, startPreview, toFlights, toGlobe } from './preview.js';
import { setupSettings } from './settings.js';
import { PHONE, setupSheet } from './sheet.js';
import { $, state } from './state.js';
import { setupTheme } from './theme.js';
import { openTour, setupTour } from './tour.js';
import { leaveWelcome, openWelcome, welcoming } from './welcome.js';

let sheet;

// The phone's own back button or gesture: closes whatever is on top.
function goBack() {
  const box = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (box) closeDialog(box);
  else if (state.exporting) ask('Stop making this video?', { yes: 'Stop', no: 'Keep going', danger: true }).then((yes) => yes && stopExport());
  else return closeLast() || sheet.close();
  return true;
}

// A small click under the finger when something is chosen.
function setupHaptics() {
  // Rings around the chosen control are for people using a keyboard.
  addEventListener('keydown', (e) => /^(Tab|Arrow)/.test(e.key) && document.documentElement.classList.add('keys'));
  addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button, label.file, summary');
    if (!b || b.disabled) return;
    if (b.matches('.primary')) platform.haptic('press');
    else if (!b.matches('.tap')) platform.haptic('select');
  });
  $('checks').addEventListener('change', () => platform.haptic('select'));
}

async function main() {
  $('logo').innerHTML = pageLogo();
  setupTheme();
  setupDialogs();
  // A finished video no longer matches once something changes.
  hooks.changed = () => {
    changed();
    saveStyle();
  };
  hooks.greeting = welcoming;
  hooks.styling = () => !!sheet?.isOpen() && document.body.dataset.tab !== 'flights';
  // A tap on the video, while a panel is open: back to the video.
  hooks.tapped = () => sheet.isOpen() && sheet.close();
  hooks.built = (flights, length) => {
    fitChecks(flights);
    fitLength(flights.length, length);
  };
  setupControls();
  sheet = setupSheet({
    onTab: (tab) => {
      state.ending = false;
      if (tab === 'size') shapeShift(document.querySelector('#tabs [data-tab=size] svg'));
      if (!hooks.styling() || !state.ready) return;
      toFlights();
      if (tab === 'motion' && !calm()) setPlaying(true); // only movement shows these
      draw();
    },
    onChange: () => {
      state.ending = false;
      $('tapBtn').setAttribute('aria-label', sheet?.isOpen() ? 'Back to the video' : 'Play or pause');
    },
  });
  setupTour();
  setupExport();
  // The tour points at the main screen, so that has to be in view.
  const tour = () => {
    const moving = sheet.close() | leaveWelcome();
    setTimeout(openTour, moving && !calm() ? 680 : 0);
  };
  setupSettings({ tour });
  setupHaptics();
  startPreview();
  const list = setupFlights({ airports: () => state.airports, flights: () => state.mine, change: setMine, haptic: platform.haptic });
  onFlights(list.render);
  platform.onBack?.(goBack);
  $('logo').addEventListener('click', () => flyover($('logo')));

  const open = (bytes, name) => {
    leaveWelcome();
    sheet.show('flights');
    if (bytes) importCsv(decodeText(bytes), name);
    else ask('That file could not be opened. Save it to Files first, then import it here.');
  };
  $('fileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    // Clear the choice so picking the same file again (after editing it) works.
    e.target.value = '';
    if (!file) return;
    open(await file.arrayBuffer(), file.name);
  });
  const addFirst = () => {
    leaveWelcome();
    sheet.show('flights');
    $('addFrom').focus({ preventScroll: true });
  };
  $('startAdd').addEventListener('click', () => (state.mine.length ? leaveWelcome() : addFirst()));
  $('sampleBtn').addEventListener('click', addFirst);
  $('startImport').addEventListener('click', () => $('fileInput').click());
  $('startTour').addEventListener('click', tour);
  $('welcomeSkip').addEventListener('click', leaveWelcome);
  $('exportBtn').addEventListener('click', () => exportVideo({ onStart: sheet.close }));
  $('stopBtn').addEventListener('click', stopExport);

  $('busy').hidden = false;
  $('busy').querySelector('span').textContent = 'Loading airports…';
  try {
    await loadBaseData();
    // Start with something to look at; adding a flight of your own replaces it.
    await loadFlights();
    openWelcome();
    await new Promise((r) => setTimeout(r, 200));
    await settled();
    if (welcoming()) toGlobe();
    else state.t = Math.min(5, getDuration());
    draw();
    document.body.classList.add('loaded');
    platform.onFile?.(open); // also the file Flyby was started with
    if (PHONE.matches && !calm()) setPlaying(true);
  } catch (e) {
    showBuildError(e);
  }
  $('busy').querySelector('span').textContent = 'Building the globe…';
}

main();
