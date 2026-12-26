// Uses the built web app like a person would, in Chrome's engine (Android) and
// Safari's (iPhone). Run `npm run build:web` first, or `npm run test:app`.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { serve } from './serve.js';

const PHONE = { viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true };
const TWO = [{ from: 'BOM', to: 'DXB' }, { from: 'DXB', to: 'LHR' }];
let site;
before(async () => { site = await serve(); });
after(() => site.close());

for (const [name, engine, options] of [
  ['chrome', chromium, { args: ['--use-angle=metal', '--ignore-gpu-blocklist'] }],
  ['safari', webkit, {}],
]) {
  // One at a time on GitHub: its virtual Macs drop the graphics when several globes run at once.
  describe(name, { concurrency: process.env.CI ? 1 : 3 }, () => {
    let browser;
    before(async () => { browser = await engine.launch(options); });
    after(() => browser.close());

    // Opens the app with some saved things. Any page error fails the test.
    async function open({ storage = { 'flyby.welcomed': '2' }, device = PHONE } = {}) {
      const context = await browser.newContext(device);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${site.url}privacy.html`); // same place, without starting the app
      await page.evaluate((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)), storage);
      await page.goto(site.url);
      await page.waitForSelector('body.loaded', { timeout: 40000 });
      return {
        page,
        tab: async (t) => { await page.tap(`#tabs [data-tab=${t}]`); await page.waitForTimeout(550); },
        add: async (from, to) => {
          await page.fill('#addFrom', from);
          await page.press('#addFrom', 'Enter');
          await page.fill('#addTo', to);
          await page.press('#addTo', 'Enter');
          await page.tap('#addBtn');
        },
        list: () => page.$$eval('#mineList .flight b', (all) => all.map((b) => b.textContent)),
        close: async () => { await context.close(); assert.deepEqual(errors, []); },
      };
    }

    test('first visit: welcome, add a flight, and it is still there next time', async () => {
      const { page, add, list, close } = await open({ storage: {} });
      assert.equal(await page.isVisible('#welcome'), true);
      await page.tap('#startAdd');
      await page.waitForTimeout(600);
      await add('mumbai', 'dubai');
      assert.deepEqual(await list(), ['Mumbai → Dubai']);
      assert.equal(await page.inputValue('#addFrom'), 'Dubai (DXB)'); // the next one starts there
      await page.tap('#returnBtn');
      assert.deepEqual(await list(), ['Mumbai → Dubai', 'Dubai → Mumbai']);
      await page.tap('#sheetDone');
      await page.reload();
      await page.waitForSelector('body.loaded');
      assert.equal(await page.isVisible('#welcome'), false);
      assert.deepEqual(await list(), ['Mumbai → Dubai', 'Dubai → Mumbai']);
      await close();
    });

    const saved = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('flyby.flights'))?.flights || []).map((f) => f.from + f.to));
    const file = (text) => ({ name: 'log.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });

    test('saved flights survive when the sample file does not load', async () => {
      const { page, tab, add, close } = await open({ storage: { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify(TWO) } });
      await page.route('**/sample-flights.csv', (r) => r.abort());
      await page.reload();
      await page.waitForSelector('body.loaded');
      await tab('flights');
      await add('SFO', 'SEA');
      assert.deepEqual(await saved(page), ['BOMDXB', 'DXBLHR', 'SFOSEA']);
      await close();
    });

    test('undo is gone after an import, so it cannot delete the new flights', async () => {
      const { page, tab, close } = await open({ storage: { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify(TWO) } });
      await tab('flights');
      await page.click('#mineList [aria-label^="Delete"] >> nth=0');
      assert.equal(await page.isVisible('#addNote .link'), true);
      await page.setInputFiles('#fileInput', file('from,to\nSFO,SEA\n'));
      await page.waitForFunction(() => document.querySelectorAll('#mineList .flight').length === 2);
      assert.equal(await page.isVisible('#addNote .link'), false);
      assert.equal((await saved(page)).includes('SFOSEA'), true);
      await close();
    });

    test('two tabs keep each other\'s flights', async () => {
      const { page, tab, add, close } = await open({ storage: { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify(TWO) } });
      const other = await page.context().newPage();
      await other.goto(`${site.url}privacy.html`);
      await other.evaluate(() => {
        const all = JSON.parse(localStorage.getItem('flyby.flights'));
        all.flights.push({ id: 'x', from: 'LHR', to: 'CDG' });
        localStorage.setItem('flyby.flights', JSON.stringify(all));
      });
      await page.waitForFunction(() => document.querySelectorAll('#mineList .flight').length === 3);
      await page.bringToFront();
      await tab('flights');
      await add('SFO', 'SEA');
      assert.deepEqual(await saved(page), ['BOMDXB', 'DXBLHR', 'LHRCDG', 'SFOSEA']);
      await close();
    });

    test('dates of your own and a year replace each other', async () => {
      const { page, tab, close } = await open();
      await tab('flights');
      await page.fill('#toDate', '2025-12-31');
      assert.equal(await page.inputValue('#year'), '');
      await page.selectOption('#year', '2026');
      assert.equal(await page.inputValue('#toDate'), '');
      await close();
    });

    test('a flight from another year joins the video instead of replacing it', async () => {
      const { page, tab, add, close } = await open({ storage: { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify(TWO.map((f) => ({ ...f, date: '2026-03-01' }))) } });
      await tab('flights');
      await page.fill('#addDate', '2024-07-01');
      await add('LHR', 'JFK');
      assert.equal(await page.inputValue('#year'), '');
      await page.selectOption('#year', '2024');
      await page.waitForFunction(() => /1 in the video/.test(document.querySelector('#mineShown').textContent));
      await close();
    });

    test('a typing mistake asks instead of choosing', async () => {
      const { page, tab, close } = await open();
      await tab('flights');
      await page.fill('#addFrom', 'mumbay');
      assert.match(await page.textContent('#places'), /Did you mean.*Mumbai/s);
      await page.focus('#addFlight');
      assert.equal(await page.inputValue('#addFrom'), 'mumbay');
      await page.tap('#addBtn');
      assert.match(await page.textContent('#addNote'), /Did you mean Mumbai/);
      await page.fill('#addFrom', 'mumbai');
      assert.equal(await page.isVisible('#addNote'), false);
      await close();
    });

    test('the title is kept, and the samples are marked as samples', async () => {
      const { page, tab, add, close } = await open();
      assert.equal(await page.isVisible('#sampleBtn'), true);
      await page.tap('#sampleBtn');
      await page.waitForTimeout(600);
      await add('BOM', 'DXB');
      assert.equal(await page.isVisible('#sampleBtn'), false);
      await page.fill('#title', 'Summer');
      await page.waitForTimeout(700);
      await page.reload();
      await page.waitForSelector('body.loaded');
      assert.equal(await page.inputValue('#title'), 'Summer');
      await close();
    });

    test('the privacy policy and licenses open over the app', async () => {
      const { page, close } = await open();
      await page.tap('#settingsBtn');
      for (const [link, title, words] of [['privacy', 'Privacy policy', 'never see them'], ['licenses', 'Licenses', 'SIL OPEN FONT LICENSE']]) {
        await page.tap(`#settings a[href="${link}.html"]`);
        await page.waitForSelector('#page[open]');
        assert.equal(await page.textContent('#pageTitle'), title);
        assert.match(await page.textContent('#pageBody'), new RegExp(words, 'i'));
        await page.waitForTimeout(500);
        await page.tap('#pageClose');
        await page.waitForSelector('#page:not([open])', { state: 'attached' });
      }
      assert.equal(await page.isVisible('#settings'), true);
      await close();
    });

    test('the video fits its frame after the first screen', async () => {
      const { page, close } = await open({ storage: {} });
      await page.tap('#welcomeSkip');
      await page.waitForTimeout(1200);
      const [frame, canvas] = await page.evaluate(() => ['#frame', '#stage canvas'].map((q) => document.querySelector(q).getBoundingClientRect().width));
      assert.ok(Math.abs(frame - canvas) < 2, `frame ${frame}, video ${canvas}`);
      await close();
    });

    test('the buttons keep clear of the video when the phone reports its home bar late', async () => {
      const { page, close } = await open();
      await page.addStyleTag({ content: '#tabs { padding-bottom: 40px !important; } #exportBar { bottom: 97px !important; }' });
      await page.waitForTimeout(700);
      const [play, create] = await page.evaluate(() => ['.transport', '#exportBtn'].map((q) => document.querySelector(q).getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom })));
      assert.ok(play.bottom <= create.top, `play bar ends at ${play.bottom}, button starts at ${create.top}`);
      await close();
    });

    test('settings: the theme changes, is remembered, and can follow the device again', async () => {
      const { page, close } = await open();
      const theme = () => page.evaluate(() => document.documentElement.dataset.theme || 'auto');
      assert.equal(await theme(), 'auto');
      await page.tap('#settingsBtn');
      await page.waitForTimeout(600);
      await page.tap('#appTheme [data-v=dark]');
      await page.waitForTimeout(700);
      assert.equal(await theme(), 'dark');
      await page.tap('#settingsClose');
      await page.waitForTimeout(600);
      assert.equal(await page.isVisible('#settings'), false);
      await page.reload();
      await page.waitForSelector('body.loaded');
      assert.equal(await theme(), 'dark');
      await page.tap('#settingsBtn');
      await page.waitForTimeout(600);
      assert.equal(await page.getAttribute('#appTheme [data-v=dark]', 'aria-pressed'), 'true');
      await page.tap('#appTheme [data-v=auto]');
      await page.waitForTimeout(700);
      assert.equal(await theme(), 'auto');
      // No account and nothing for sale yet: those parts stay away.
      assert.equal(await page.isVisible('#accountPart'), false);
      assert.equal(await page.isVisible('#planPart'), false);
      await close();
    });

    test('flights can be moved, deleted and brought back', async () => {
      const { page, tab, list, close } = await open({ storage: { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify(TWO) } });
      await tab('flights');
      await page.tap('#mineList li:first-child .down');
      assert.deepEqual(await list(), ['Dubai → London', 'Mumbai → Dubai']);
      await page.tap('#mineList li:first-child .x:last-child');
      assert.deepEqual(await list(), ['Mumbai → Dubai']);
      await page.tap('#addNote button');
      assert.equal((await list()).length, 2);
      await page.tap('#clearBtn');
      await page.tap('#askNo');
      assert.equal((await list()).length, 2);
      await page.tap('#clearBtn');
      await page.tap('#askYes');
      await page.waitForFunction(() => document.getElementById('mine').hidden);
      await close();
    });

    test('a file can be imported', async () => {
      const { page, tab, list, close } = await open();
      await tab('flights');
      await page.setInputFiles('#fileInput', { name: 'my.csv', mimeType: 'text/csv', buffer: Buffer.from('date,from,to\n2026-01-02,BOM,DXB\n2026-01-01,DEL,BOM\n2026-01-03,BOM,QQQ\n') });
      await page.waitForFunction(() => /Added 2 flights/.test(document.getElementById('dataNote').textContent));
      assert.deepEqual(await list(), ['Delhi → Mumbai', 'Mumbai → Dubai']);
      assert.match(await page.textContent('#dataNote'), /1 row skipped/);
      await close();
    });

    test('the look and options are remembered', async () => {
      const { page, tab, close } = await open();
      await tab('look');
      await page.tap('#look [data-v=neon]');
      await tab('size');
      await page.tap('#format [data-v=square]');
      await page.waitForTimeout(400);
      await page.reload();
      await page.waitForSelector('body.loaded');
      assert.equal(await page.getAttribute('#look .on', 'data-v'), 'neon');
      assert.equal(await page.textContent('#exportBtn'), 'Create my post');
      await close();
    });

    test('panels open, switch and close', async () => {
      const { page, tab, close } = await open();
      const isOpen = () => page.evaluate(() => document.body.classList.contains('sheet-open'));
      for (const t of ['look', 'motion', 'text', 'size', 'flights']) {
        await tab(t);
        assert.equal(await isOpen(), true, t);
      }
      await tab('flights'); // the tab in use closes its own panel
      assert.equal(await isOpen(), false);
      await close();
    });

    test('makes a video that plays', { timeout: 90000 }, async () => {
      const { page, close } = await open({ storage: { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify(TWO) } });
      await page.tap('#exportBtn');
      await page.waitForFunction(() => !document.getElementById('result').hidden || document.getElementById('ask').open, null, { timeout: 80000 });
      assert.equal(await page.evaluate(() => document.getElementById('ask').open && document.getElementById('askText').textContent), false);
      const video = await page.evaluate(() => new Promise((resolve, reject) => {
        const v = document.createElement('video');
        v.muted = true;
        v.onloadeddata = () => resolve({ w: v.videoWidth, h: v.videoHeight, s: v.duration });
        v.onerror = () => reject(new Error(v.error?.message || 'does not play'));
        v.src = document.getElementById('downloadLink').href;
        v.load();
      }));
      assert.deepEqual([video.w, video.h], [1080, 1920]);
      assert.ok(Math.abs(video.s - 15.6) < 0.2, `${video.s} seconds`);
      await close();
    });

    test('the last video stays within reach after a change', { timeout: 90000 }, async () => {
      const { page, tab, close } = await open({ storage: { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify(TWO) } });
      assert.equal(await page.isVisible('#lastBtn'), false);
      await page.tap('#exportBtn');
      await page.waitForSelector('#result', { state: 'visible', timeout: 80000 });
      await tab('look');
      await page.tap('#look button:nth-child(2)');
      await page.tap('#sheetDone');
      await page.waitForTimeout(900);
      assert.equal(await page.textContent('#exportBtn'), 'Update my Reel');
      await page.tap('#lastBtn');
      await page.waitForFunction(() => document.querySelector('#made').readyState >= 2);
      assert.equal(await page.isVisible('#downloadLink'), true);
      await page.tap('#watchBack');
      assert.equal(await page.isVisible('#made'), false);
      assert.equal(await page.isVisible('#exportBtn'), true);
      // Undoing the change makes the last video the current one again. A tap on
      // the video closes the panel.
      await tab('look');
      await page.tap('#look button:nth-child(1)');
      await page.waitForTimeout(500);
      await page.tap('#tapBtn');
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => document.body.classList.contains('sheet-open')), false);
      assert.equal(await page.isVisible('#downloadLink'), true);
      assert.equal(await page.isVisible('#exportBtn'), false);
      // Another shape is another video.
      await tab('size');
      await page.tap('#format [data-v=square]');
      assert.equal(await page.textContent('#exportBtn'), 'Create my post');
      await close();
    });

    test('a video can be canceled', async () => {
      const { page, close } = await open();
      await page.tap('#exportBtn');
      await page.waitForFunction(() => /%/.test(document.getElementById('progressText').textContent), null, { timeout: 20000 });
      // The ring sits on the video's edge.
      const [ring, frame] = await page.$$eval('#ring, #frame', (all) => all.sort((x) => (x.id === 'ring' ? -1 : 1)).map((e) => e.getBoundingClientRect().toJSON()));
      for (const side of ['left', 'top', 'right', 'bottom']) assert.ok(Math.abs(ring[side] - frame[side]) < 1.5, side);
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#ring .tip')).opacity), '1', 'the light never goes out');
      await page.tap('#stopBtn');
      await page.waitForSelector('#create', { state: 'visible', timeout: 15000 });
      assert.equal(await page.isVisible('#ring'), false);
      assert.equal(await page.isVisible('#light'), false);
      assert.equal(await page.isVisible('#result'), false);
      await close();
    });

    const three = { 'flyby.welcomed': '2', 'flyby.flights': JSON.stringify([...TWO, { from: 'LHR', to: 'JFK' }]) };

    test('a flight is moved by holding it, and scrolling or tapping still works', async () => {
      const { page, tab, list, close } = await open({ storage: three });
      await tab('flights');
      // A finger on the first flight: how long it rests, then how far it goes.
      const finger = (rest, by) => page.evaluate(async ([ms, y]) => {
        const li = document.querySelector('#mineList li');
        const at = li.querySelector('.flight');
        const r = at.getBoundingClientRect();
        const send = (type, dy) => at.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', button: 0, clientX: r.left + 40, clientY: r.top + 20 + dy }));
        const wait = (t) => new Promise((done) => setTimeout(done, t));
        send('pointerdown', 0);
        await wait(ms);
        const lifted = li.classList.contains('moving');
        for (let i = 1; i <= 8; i++) { send('pointermove', (y * i) / 8); await wait(30); }
        await wait(80);
        send('pointerup', y);
        await wait(120);
        return lifted;
      }, [rest, by]);
      assert.equal(await finger(40, 130), false); // a quick move scrolls
      assert.deepEqual(await list(), ['Mumbai → Dubai', 'Dubai → London', 'London → New York']);
      assert.equal(await finger(420, 130), true);
      assert.deepEqual(await list(), ['Dubai → London', 'London → New York', 'Mumbai → Dubai']);
      assert.equal(await page.isVisible('#editing'), false); // letting go was not a tap
      await page.tap('#mineList li:nth-child(2) .flight');
      assert.equal(await page.textContent('#editing'), 'Changing flight 2: London to New York');
      assert.equal(await page.textContent('#addBtn'), 'Save changes');
      await close();
    });

    test('changing the look or text shows a flight under way', async () => {
      const { page, tab, close } = await open({ storage: three });
      const now = () => page.$eval('#scrub', (e) => +e.value / +e.max);
      for (const t of ['look', 'text', 'size']) {
        await page.$eval('#scrub', (e) => { e.value = 0; e.dispatchEvent(new Event('input', { bubbles: true })); });
        await tab(t);
        const at = await now();
        assert.ok(at > 0.15 && at < 0.85, `${t}: ${at}`);
        assert.equal(await page.isVisible('#sampleBtn'), false);
        await page.tap('#sheetDone');
        await page.waitForTimeout(400);
      }
      await close();
    });

    test('switches for details that no flight has say so', async () => {
      const { page, tab, add, close } = await open({ storage: three });
      await tab('text');
      assert.equal(await page.isDisabled('#checks [data-k=date]'), true);
      assert.match(await page.textContent('#checks label:has([data-k=date])'), /none added yet/);
      await tab('flights');
      await page.fill('#addDate', '2026-05-01');
      await add('JFK', 'SFO');
      await page.waitForTimeout(700);
      await page.tap('#sheetDone');
      await page.waitForTimeout(400);
      await tab('text');
      assert.equal(await page.isDisabled('#checks [data-k=date]'), false);
      await close();
    });

    test('the camera follows the plane, also for people who never chose', async () => {
      const on = (page) => page.getAttribute('#camera .on', 'data-v');
      const old = await open({ storage: { ...three, 'flyby.style': JSON.stringify({ camera: 'route', speed: '1.5' }) } });
      assert.equal(await on(old.page), 'follow');
      assert.equal(await old.page.getAttribute('#speed .on', 'data-v'), '1.5');
      await old.tab('motion');
      await old.page.tap('#camera [data-v=route]');
      await old.page.waitForTimeout(500);
      await old.page.reload();
      await old.page.waitForSelector('body.loaded');
      assert.equal(await on(old.page), 'route'); // a real choice stays
      await old.close();
    });

    test('the first screen offers the tour, which points at every button', async () => {
      const { page, close } = await open({ storage: {} });
      await page.tap('#startTour');
      await page.waitForSelector('#tour[open]');
      const seen = [];
      while (await page.isVisible('#tour')) {
        await page.waitForTimeout(560);
        seen.push(await page.textContent('#tourTitle'));
        const [light, card] = await page.$$eval('#tourLight, #tourCard', (all) => all.map((e) => e.getBoundingClientRect().toJSON()));
        assert.ok(card.left >= 0 && card.right <= 393 && card.top >= 0 && card.bottom <= 760, `${seen.at(-1)}: on the screen`);
        if (seen.length > 1) assert.ok(card.bottom <= light.top || card.top >= light.bottom, `${seen.at(-1)}: not over the button`);
        await page.tap('#tourNext');
        if (seen.at(-1) === 'Settings') await page.waitForSelector('#tour', { state: 'hidden' });
        else await page.waitForTimeout(260);
      }
      assert.deepEqual(seen, ['Your video', 'Flights', 'Look', 'Motion', 'Text', 'Size', 'Instagram view', 'Create', 'Settings']);
      await page.reload();
      await page.waitForSelector('body.loaded');
      assert.equal(await page.isVisible('#welcome'), false);
      await page.tap('#settingsBtn');
      await page.waitForTimeout(500);
      await page.tap('#tourBtn');
      await page.waitForSelector('#tour[open]');
      await page.waitForTimeout(400);
      await page.tap('#tourSkip');
      await page.waitForSelector('#tour', { state: 'hidden' });
      await close();
    });

    test('people with flights see the first screen without losing them', async () => {
      const { page, list, close } = await open({ storage: { 'flyby.flights': three['flyby.flights'] } });
      assert.equal(await page.textContent('#startAdd'), 'Continue');
      await page.tap('#startAdd');
      await page.waitForTimeout(500);
      assert.equal(await page.isVisible('#welcome'), false);
      assert.equal((await list()).length, 3);
      await close();
    });

    test('a length sets the speed, and a speed the length', async () => {
      const { page, tab, close } = await open({ storage: three });
      const on = (id) => page.evaluate((i) => document.querySelector(`#${i} .on`)?.dataset.v, id);
      await tab('motion');
      assert.equal(await on('length'), '');
      assert.equal(await page.isDisabled('#length [data-v="90"]'), true); // three flights can't fill it
      await page.tap('#length [data-v="30"]');
      await page.waitForFunction(() => document.querySelector('#lengthNow').textContent === '0:30');
      assert.equal(await on('speed'), undefined);
      await page.tap('#speed [data-v="0.5"]');
      await page.waitForFunction(() => document.querySelector('#lengthNow').textContent !== '0:30');
      assert.equal(await on('length'), '');
      assert.equal(await on('speed'), '0.5');
      await close();
    });

    test('everything to tap is large enough for a finger', async () => {
      const { page, tab, close } = await open({ storage: three });
      const small = [];
      for (const t of ['flights', 'look', 'motion', 'text', 'size']) {
        await tab(t);
        if (t === 'look') await page.tap('#customBtn');
        small.push(...await page.$$eval('button, select, label:has(input), a', (all) => all.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height).map((e) => [e.id || e.className || e.textContent.trim(), Math.round(e.getBoundingClientRect().height), Math.round(e.getBoundingClientRect().width)]).filter(([, h, w]) => h < 40 || w < 38)));
      }
      assert.deepEqual(small, []);
      await close();
    });

    test('nothing sticks out on small and large screens', async () => {
      for (const device of [{ ...PHONE, viewport: { width: 320, height: 568 } }, { viewport: { width: 1280, height: 800 }, hasTouch: true }]) {
        const { page, tab, close } = await open({ device });
        for (const t of ['look', 'motion', 'text', 'size', 'flights']) {
          await tab(t);
          const out = await page.evaluate(() => [...document.querySelectorAll('button, input, select, label')].filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert], .cards') && (r.left < -1 || r.right > innerWidth + 1);
          }).map((e) => e.id || e.textContent.trim()));
          assert.deepEqual(out, [], t);
        }
        await close();
      }
    });
  });
}
