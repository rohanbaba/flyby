// Flyby web app: pick flights and options, preview live, and record the
// video on this device. Nothing is uploaded anywhere. This file starts the
// parts and connects them; see docs/architecture.md for what each one does.
import { getDuration } from '../src/scenes/main.js';
import { pageLogo } from '../src/scenes/brand.js';
import { saveStyle, setupControls } from './controls.js';
import { ask, closeDialog, setupDialogs } from './dialog.js';
import { exportVideo, hideResult, stopExport } from './export.js';
import { setupFlights } from './flights-ui.js';
import { importCsv, loadBaseData, loadFlights, onFlights, setMine } from './library.js';
import { calm } from './motion.js';
// The phone app swaps this file for app/platform.js (see scripts/build-web.mjs).
import * as platform from './platform.js';
import { draw, hooks, setPlaying, settled, showBuildError, startPreview } from './preview.js';
import { setupSettings } from './settings.js';
import { PHONE, setupSheet } from './sheet.js';
import { $, state } from './state.js';
import { setupTheme } from './theme.js';
import { leaveWelcome, openWelcome, welcoming } from './welcome.js';

let sheet;

// The phone's own back button or gesture: closes whatever is on top.
function goBack() {
  const box = document.querySelector('dialog[open]');
  if (box) closeDialog(box);
  else if (state.exporting) ask('Stop making this video?', { yes: 'Stop', no: 'Keep going', danger: true }).then((yes) => yes && stopExport());
  else if (!sheet.close() && $('result').hidden) return false;
  else hideResult();
  return true;
}

// A small click under the finger when something is chosen.
function setupHaptics() {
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
    hideResult();
    saveStyle();
  };
  hooks.loops = welcoming;
  setupControls();
  sheet = setupSheet();
  setupSettings();
  setupHaptics();
  startPreview();
  const list = setupFlights({ airports: () => state.airports, flights: () => state.mine, change: setMine, haptic: platform.haptic });
  onFlights(list.render);
  platform.onBack?.(goBack);

  $('fileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    // Clear the choice so picking the same file again (after editing it) works.
    e.target.value = '';
    if (!file) return;
    if (welcoming()) {
      leaveWelcome();
      sheet.show('flights');
    }
    importCsv(await file.text(), file.name);
  });
  $('startAdd').addEventListener('click', () => {
    leaveWelcome();
    sheet.show('flights');
    $('addFrom').focus({ preventScroll: true });
  });
  $('startImport').addEventListener('click', () => $('fileInput').click());
  $('startSample').addEventListener('click', leaveWelcome);
  $('exportBtn').addEventListener('click', () => exportVideo({ onStart: sheet.close }));
  $('stopBtn').addEventListener('click', stopExport);
  $('againBtn').addEventListener('click', hideResult);

  $('busy').hidden = false;
  $('busy').querySelector('span').textContent = 'Loading airports…';
  try {
    await loadBaseData();
    // Start with something to look at; adding a flight of your own replaces it.
    await loadFlights();
    openWelcome();
    await new Promise((r) => setTimeout(r, 200));
    await settled();
    state.t = Math.min(5, getDuration());
    draw();
    document.body.classList.add('loaded');
    if (PHONE.matches && !calm()) setPlaying(true);
  } catch (e) {
    showBuildError(e);
  }
  $('busy').querySelector('span').textContent = 'Building the globe…';
}

main();
