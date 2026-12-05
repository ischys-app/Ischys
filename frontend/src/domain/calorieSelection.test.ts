/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { healthEnergy, INITIAL_SELECTION, selectCalories, storedCalories } from './calorieSelection.ts';

const base = { nowMs: 1_000_000, activeMs: 1_800_000, bodyweightKg: 80 }; // estimate = 100

test('no session: the estimate, marked', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: null, lastHrAtMs: null });
  assert.deepEqual(r.reading, { kcal: 100, estimated: true });
});

test('builder with live HR and ≥ 50 % of the estimate: measured', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: 50, lastHrAtMs: base.nowMs - 5_000 });
  assert.deepEqual(r.reading, { kcal: 50, estimated: false });
  assert.equal(r.state.onBuilder, true);
});

test('builder under 50 % of the estimate: still the estimate', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: 49, lastHrAtMs: base.nowMs });
  assert.deepEqual(r.reading, { kcal: 100, estimated: true });
});

test('builder without live HR (none in 120 s): the estimate', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: 90, lastHrAtMs: base.nowMs - 120_001 });
  assert.equal(r.reading.estimated, true);
});

test('no flicker: once on the builder it stays while HR is live, even under 50 %', () => {
  const r = selectCalories({ onBuilder: true }, { ...base, builderKcal: 30, lastHrAtMs: base.nowMs - 60_000 });
  assert.deepEqual(r.reading, { kcal: 30, estimated: false });
});

test('back to the estimate only after HR is gone > 2 min', () => {
  const r = selectCalories({ onBuilder: true }, { ...base, builderKcal: 80, lastHrAtMs: base.nowMs - 120_001 });
  assert.deepEqual(r.reading, { kcal: 100, estimated: true });
  assert.equal(r.state.onBuilder, false);
});

test('no bodyweight, HR live, builder > 0: measured at once', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, bodyweightKg: null, builderKcal: 12, lastHrAtMs: base.nowMs });
  assert.deepEqual(r.reading, { kcal: 12, estimated: false });
});

test('no bodyweight and no HR: null, never 0', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, bodyweightKg: null, builderKcal: 0, lastHrAtMs: null });
  assert.deepEqual(r.reading, { kcal: null, estimated: false });
});

test('values are floored', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, activeMs: 1_000_000, builderKcal: null, lastHrAtMs: null }); // 55.55…
  assert.equal(r.reading.kcal, 55);
});

test('healthEnergy: Watch-measured energy wins, then the finish reading, else 0', () => {
  assert.deepEqual(healthEnergy(310, { kcal: 200, estimated: true }), { kcal: 310, estimated: false });
  assert.deepEqual(healthEnergy(null, { kcal: 200, estimated: true }), { kcal: 200, estimated: true });
  assert.deepEqual(healthEnergy(0, null), { kcal: 0, estimated: false });
  assert.deepEqual(healthEnergy(0, { kcal: 200, estimated: true }), { kcal: 200, estimated: true });
  assert.deepEqual(healthEnergy(null, { kcal: null, estimated: false }), { kcal: 0, estimated: false });
});

test('storedCalories: a Watch total replaces anything; a measured phone reading takes the final builder total; an estimate is kept (null = no update)', () => {
  assert.deepEqual(storedCalories({ finish: { kcal: 100, estimated: true }, watchKcal: 260, phoneFinalKcal: null }), { kcal: 260, estimated: false });
  assert.deepEqual(storedCalories({ finish: { kcal: 140, estimated: false }, watchKcal: null, phoneFinalKcal: 151.2 }), { kcal: 151.2, estimated: false });
  assert.equal(storedCalories({ finish: { kcal: 100, estimated: true }, watchKcal: null, phoneFinalKcal: 20 }), null);
  assert.equal(storedCalories({ finish: null, watchKcal: 0, phoneFinalKcal: null }), null);
});

test('Android: no Wear energy → the estimate is what Health Connect gets', () => {
  // On Android the measured energy is the Wear session's only (never other
  // apps' Health Connect energy), so with none the estimate is written.
  assert.deepEqual(healthEnergy(null, { kcal: 180, estimated: true }), { kcal: 180, estimated: true });
});
