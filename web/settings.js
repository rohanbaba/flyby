// The Settings screen: how the app looks, and everything about it. Later the
// place for an account and a paid plan: those parts show once the platform
// offers them (see plan.js).
import { closeDialog } from './dialog.js';
import { pullDown, slidingThumb } from './motion.js';
import * as platform from './platform.js';
import { plan } from './controls.js';
import { PHONE } from './sheet.js';
import { $ } from './state.js';
import { chooseTheme, themeChoice } from './theme.js';

// Each part: is it there, and what fills it. Returns elements.
const PARTS = [
  { id: 'account', there: () => !!platform.account, fill: () => platform.account.panel() },
  { id: 'plan', there: () => plan.sells(), fill: () => [planCard()] },
];

function planCard() {
  const card = document.createElement('div');
  card.className = 'plan-card';
  const b = document.createElement('b');
  b.textContent = 'Flyby Plus';
  const button = document.createElement('button');
  button.className = 'btn primary';
  button.textContent = plan.owned() ? 'Active' : 'See what it adds';
  button.disabled = plan.owned();
  button.addEventListener('click', () => plan.buy());
  card.append(b, button);
  return card;
}

export function setupSettings() {
  const box = $('settings');
  const show = () => {
    for (const p of PARTS) {
      const at = $(`${p.id}Part`);
      at.hidden = !p.there();
      if (!at.hidden) at.replaceChildren(...p.fill());
    }
    const now = themeChoice();
    for (const b of $('appTheme').querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.v === now);
      b.setAttribute('aria-pressed', b.dataset.v === now);
    }
  };
  slidingThumb($('appTheme'));
  $('appTheme').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.v === themeChoice()) return;
    chooseTheme(b.dataset.v, b, show);
  });
  $('settingsBtn').addEventListener('click', () => {
    show();
    box.showModal();
  });
  $('settingsClose').addEventListener('click', () => closeDialog(box));
  pullDown($('settingsHead'), box, { when: () => PHONE.matches, close: (by) => closeDialog(box, '', by) });
  plan.onChange(show);
  $('version').textContent = `Flyby ${__VERSION__}`;
}
