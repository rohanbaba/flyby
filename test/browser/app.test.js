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
  describe(name, { concurrency: 3 }, () => {
    let browser;
    before(async () => { browser = await engine.launch(options); });
    after(() => browser.close());

    // Opens the app with some saved things. Any page error fails the test.
    async function open({ storage = { 'flyby.welcomed': '1' }, device = PHONE } = {}) {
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

    test('the video fits its frame after the first screen', async () => {
      const { page, close } = await open({ storage: {} });
      await page.tap('#startSample');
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
      const { page, tab, list, close } = await open({ storage: { 'flyby.flights': JSON.stringify(TWO) } });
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
      const { page, close } = await open({ storage: { 'flyby.welcomed': '1', 'flyby.flights': JSON.stringify(TWO) } });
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

    test('a video can be canceled', async () => {
      const { page, close } = await open();
      await page.tap('#exportBtn');
      await page.waitForFunction(() => /%/.test(document.getElementById('progressText').textContent), null, { timeout: 20000 });
      await page.tap('#stopBtn');
      await page.waitForFunction(() => !document.getElementById('exportBtn').hidden && !document.getElementById('exportBtn').disabled, null, { timeout: 15000 });
      assert.equal(await page.isVisible('#result'), false);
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
