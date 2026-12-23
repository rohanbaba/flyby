// What is free and what is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAID, createPlan } from '../web/plan.js';

const store = (owned, buys = true) => ({ owned: async () => owned, buy: async () => buys, restore: async () => buys });

test('everything is free today', () => assert.deepEqual(PAID, []));

test('without a store nothing is ever locked', () => {
  const plan = createPlan(['sync'], null);
  assert.equal(plan.allowed('sync'), true);
  assert.equal(plan.sells(), false);
});

test('paid features open once bought, and say so', async () => {
  const plan = createPlan(['sync'], store(false));
  let told = 0;
  plan.onChange(() => told++);
  await plan.load();
  assert.equal(plan.allowed('sync'), false);
  assert.equal(plan.allowed('look:earth'), true);
  await plan.buy();
  assert.equal(plan.allowed('sync'), true);
  assert.equal(told, 1);
});

test('a purchase that is stopped changes nothing', async () => {
  const plan = createPlan(['sync'], store(false, false));
  assert.equal(await plan.buy(), false);
  assert.equal(plan.allowed('sync'), false);
});

test('a store that does not answer never takes away what was bought', async () => {
  const s = store(true);
  const plan = createPlan(['sync'], s);
  await plan.load();
  s.owned = async () => { throw new Error('offline'); };
  await plan.load();
  assert.equal(plan.allowed('sync'), true);
});
