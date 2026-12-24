// The phone layout: the video fills the screen, a tab bar sits under the
// thumb, and each tab opens a panel that slides up and can be flicked away.
// On wide screens the same panels simply sit beside the video.
import { pullDown } from './motion.js';

const $ = (id) => document.getElementById(id);
export const PHONE = matchMedia('(max-width: 860px) and (orientation: portrait), (max-width: 560px)');

export function setupSheet({ onChange = () => {}, onTab = () => {} } = {}) {
  const root = document.documentElement;
  const { body } = document;
  const sheet = $('sheet');
  const tabs = $('tabs');
  const buttons = [...tabs.querySelectorAll('button')];
  const panel = () => document.querySelector(`[data-panel="${body.dataset.tab}"]`);
  let open = false;

  // Sizes the panel to what is in it, and leaves the rest to the video.
  function size() {
    if (!PHONE.matches) return;
    const view = window.visualViewport;
    const covered = view ? innerHeight - view.height - view.offsetTop : 0;
    const keyboard = covered > 80 ? covered : 0; // iPhones keep the page's height
    const bar = body.classList.contains('typing') ? 0 : tabs.offsetHeight;
    const room = innerHeight - keyboard - bar - document.querySelector('.top').getBoundingClientRect().bottom;
    const half = Math.round(innerHeight * 0.5);
    const inside = $('sheetHead').offsetHeight + panel().offsetHeight + 28;
    const height = body.dataset.tab === 'flights' ? room : Math.min(inside, half, room);
    // Placed by its top edge: the keyboard and the tab bar come and go below it
    // without moving a button from under the finger.
    root.style.setProperty('--sheet-top', `${Math.round(innerHeight - keyboard - bar - height)}px`);
    root.style.setProperty('--sheet-at', `${Math.round(keyboard + bar)}px`);
    root.style.setProperty('--below', `${Math.round(open ? Math.min(height, half) + tabs.offsetHeight : tabs.offsetHeight + $('exportBar').offsetHeight)}px`);
  }

  function apply() {
    body.classList.toggle('sheet-open', open);
    sheet.inert = PHONE.matches && !open; // nothing hidden can be reached
    for (const b of buttons) {
      const on = b.dataset.tab === body.dataset.tab && (open || !PHONE.matches);
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
    }
    size();
    onChange(open);
  }

  function show(tab) {
    const changed = tab !== body.dataset.tab;
    body.dataset.tab = tab;
    document.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== tab));
    $('sheetTitle').textContent = buttons.find((b) => b.dataset.tab === tab).textContent.trim();
    if (changed) $('controls').scrollTop = 0;
    open = true;
    watch.disconnect();
    watch.observe(panel());
    apply();
    onTab(tab);
  }

  function close() {
    if (!open) return false;
    if (sheet.contains(document.activeElement)) document.activeElement.blur();
    open = false;
    apply();
    return true;
  }

  const watch = new ResizeObserver(size);
  // The bars around the video. Their padding counts too: phones report the room
  // for the clock and the home bar a moment after the start.
  const bars = new ResizeObserver(size);
  for (const bar of [tabs, $('exportBar'), document.querySelector('.top')]) bars.observe(bar, { box: 'border-box' });
  watch.observe(panel());
  watch.observe($('exportBar'));

  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (PHONE.matches && open && b.dataset.tab === body.dataset.tab) close();
    else show(b.dataset.tab);
  });
  tabs.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const at = buttons.indexOf(document.activeElement);
    if (!by || at < 0) return;
    e.preventDefault();
    buttons[(at + by + buttons.length) % buttons.length].focus();
  });
  $('sheetDone').addEventListener('click', close);
  // Keeps the keyboard until the tap is done: closing it first would move the
  // button out from under the finger.
  $('sheetHead').addEventListener('mousedown', (e) => e.preventDefault());

  pullDown($('sheetHead'), sheet, { when: () => PHONE.matches, close });

  // While typing, the keyboard takes the tab bar's place.
  const typing = () => sheet.contains(document.activeElement) && document.activeElement.type === 'text';
  const typed = () => {
    if (body.classList.contains('typing') === typing()) return;
    body.classList.toggle('typing', typing());
    size();
  };
  sheet.addEventListener('focusin', typed);
  sheet.addEventListener('focusout', () => setTimeout(typed, 200));

  // Android can hide the keyboard and leave the box active: finish typing then,
  // so its suggestions don't stay in the way.
  let tallest = window.visualViewport?.height || 0;
  let keyboardUp = false;
  window.visualViewport?.addEventListener('resize', () => {
    const { height } = window.visualViewport;
    tallest = Math.max(tallest, height);
    const up = height < tallest * 0.8;
    if (keyboardUp && !up && typing()) document.activeElement.blur();
    keyboardUp = up;
    size();
  });
  addEventListener('resize', size);
  PHONE.addEventListener('change', apply);
  apply();
  return { show, close, isOpen: () => open && PHONE.matches };
}
