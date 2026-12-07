/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { estimateActiveKcal } from './calorieEstimate.ts';

test('80 kg for one hour at MET 3.5 is 200 kcal', () => assert.equal(estimateActiveKcal(80, 3_600_000), 200));

test('scales with time: 30 min at 70 kg is 87.5', () => assert.equal(estimateActiveKcal(70, 1_800_000), 87.5));

test('no bodyweight → null, never 0', () => {
  assert.equal(estimateActiveKcal(null, 3_600_000), null);
  assert.equal(estimateActiveKcal(undefined, 3_600_000), null);
  assert.equal(estimateActiveKcal(0, 3_600_000), null);
  assert.equal(estimateActiveKcal(Number.NaN, 3_600_000), null);
});

test('negative or non-finite time (clock skew) counts as 0 active time', () => {
  assert.equal(estimateActiveKcal(80, -5_000), 0);
  assert.equal(estimateActiveKcal(80, Number.NaN), 0);
});
