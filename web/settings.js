// The Settings screen: how the app looks, and everything about it. Later the
// place for an account and a paid plan: those parts show once the platform
// offers them (see plan.js).
import { closeDialog } from './dialog.js';
import { GLIDE, animate, pullDown, slidingThumb } from './motion.js';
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

// Shows a page of the site over Settings. Leaving for it would throw away a
// video that isn't saved yet.
async function showPage(link) {
  const box = $('page');
  try {
    const res = await fetch(link.href);
    if (!res.ok) throw new Error(res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html').querySelector('.doc');
    $('pageTitle').textContent = doc.querySelector('h1').textContent;
    doc.querySelectorAll('h1, .back').forEach((e) => e.remove());
    doc.querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
    $('pageBody').replaceChildren(...doc.childNodes);
    box.showModal();
    $('pageBody').scrollTop = 0;
  } catch {
    location.href = link.href;
  }
}

export function setupSettings({ tour }) {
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
    // Five teeth on, so it ends looking the way it started.
    animate($('settingsBtn').querySelector('svg'), [{ transform: 'rotate(0)' }, { transform: 'rotate(225deg)' }], { duration: 900, easing: GLIDE });
    show();
    box.showModal();
  });
  $('tourBtn').addEventListener('click', () => {
    closeDialog(box);
    box.addEventListener('close', tour, { once: true });
  });
  $('settingsClose').addEventListener('click', () => closeDialog(box));
  pullDown($('settingsHead'), box, { when: () => PHONE.matches, close: (by) => closeDialog(box, '', by) });
  for (const a of box.querySelectorAll('a[data-page]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      showPage(a);
    });
  }
  $('pageClose').addEventListener('click', () => closeDialog($('page')));
  pullDown($('pageHead'), $('page'), { when: () => PHONE.matches, close: (by) => closeDialog($('page'), '', by) });
  plan.onChange(show);
  $('version').textContent = `Flyby ${__VERSION__}`;
}
