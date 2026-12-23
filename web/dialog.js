// A small message or question in the app's own style, instead of the
// browser's. Resolves to true when the main button was used.
import { calm } from './motion.js';

const $ = (id) => document.getElementById(id);

// Closes a box the way it came. from: how far it was already pulled down.
export function closeDialog(box, value = '', from = 0) {
  if (!box.open || box.classList.contains('closing')) return;
  const done = () => {
    box.classList.remove('closing');
    box.close(value);
  };
  if (calm()) return done();
  box.style.setProperty('--pulled', `${from}px`);
  box.classList.add('closing');
  // The timer is for a page in the background, where animations wait.
  Promise.race([Promise.all(box.getAnimations().map((a) => a.finished)), new Promise((r) => setTimeout(r, 400))]).then(done, done);
}

export function ask(text, { yes = 'OK', no = '', danger = false } = {}) {
  const box = $('ask');
  $('askText').textContent = text;
  $('askYes').textContent = yes;
  $('askYes').classList.toggle('danger', danger);
  $('askNo').textContent = no;
  $('askNo').hidden = !no;
  box.returnValue = '';
  box.classList.remove('closing');
  if (!box.open) box.showModal();
  return new Promise((resolve) => {
    box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true });
  });
}

export function setupDialogs() {
  $('askYes').addEventListener('click', () => closeDialog($('ask'), 'yes'));
  $('askNo').addEventListener('click', () => closeDialog($('ask')));
  // A tap outside a box closes it.
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => e.target === d && closeDialog(d));
}
