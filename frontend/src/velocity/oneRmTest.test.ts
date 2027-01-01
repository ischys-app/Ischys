import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fastestClean, fitAdvice, fitQuality, suggestLadder, testResult } from './oneRmTest.ts';

test('suggestLadder: 100 kg bench → 45/60/75/85/90 kg', () => {
  const l = suggestLadder(100);
  assert.deepEqual(
    l.map((s) => s.loadKg),
    [45, 60, 75, 85, 90],
  );
  assert.equal(l[4].optional, true);
});

test('suggestLadder rounds to the plate step and drops duplicates', () => {
  assert.deepEqual(
    suggestLadder(203).map((s) => s.loadKg),
    [92.5, 122.5, 152.5, 172.5, 182.5],
  );
  assert.deepEqual(
    suggestLadder(10, 5).map((s) => s.loadKg),
    [5, 10],
  );
});

test('fastestClean ignores thrown-out reps', () => {
  assert.equal(fastestClean({ loadKg: 60, reps: [0.9, 1.1, 0.85], excluded: [1] }), 0.9);
  assert.equal(fastestClean({ loadKg: 60, reps: [0.9], excluded: [0] }), null);
});

test('testResult: 1RM at the MVT from the fastest clean rep per set', () => {
  // v = 1.35 - 0.0115·load → 0.17 m/s at ~102.6 kg
  const pts = [45, 60, 75, 85].map((loadKg) => ({ loadKg, reps: [1.35 - 0.0115 * loadKg, 0.2], excluded: [] }));
  const r = testResult(pts, 0.17);
  assert.ok(r);
  assert.equal(r.oneRm, 102.6);
  assert.equal(r.quality, 'good');
  assert.equal(r.spreadKg, 40);
  assert.deepEqual(fitAdvice(r, 100), []);
});

test('fitQuality bands', () => {
  assert.equal(fitQuality(0.97), 'good');
  assert.equal(fitQuality(0.92), 'fair');
  assert.equal(fitQuality(0.8), 'poor');
});
