import { test } from 'node:test';
import assert from 'node:assert/strict';

import { equipmentCaveat, fastestClean, fitAdvice, fitQuality, suggestLadder, testResult } from './oneRmTest.ts';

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

test('light, flat cable test is flagged rough, not trusted', () => {
  // The reported pushdown: 15–35 kg, speed 0.88 → 0.80 m/s, MVT 0.3.
  const pts = [
    [15, 0.88],
    [20, 0.86],
    [25, 0.84],
    [35, 0.8],
  ].map(([loadKg, v]) => ({ loadKg, reps: [v], excluded: [] }));
  const r = testResult(pts, 0.3);
  assert.ok(r);
  assert.ok(r.oneRm > 140, `extrapolates far: ${r.oneRm}`);
  assert.equal(r.quality, 'good'); // the line itself is straight…
  assert.equal(r.rough, true); // …but it is stretched too far and too flat
  assert.ok(r.reachPct < 30);
  assert.equal(r.speedDropMs, 0.08);
  const tips = fitAdvice(r, 60);
  assert.match(tips[0], /only \d+% of this estimate/);
  assert.match(tips[1], /barely changed/);
  assert.ok(tips.some((t) => /30% away/.test(t)));
});

test('a test that reaches heavy loads is not rough', () => {
  const pts = [45, 60, 75, 85].map((loadKg) => ({ loadKg, reps: [1.35 - 0.0115 * loadKg], excluded: [] }));
  const r = testResult(pts, 0.17);
  assert.ok(r);
  assert.equal(r.rough, false);
  assert.ok(r.reachPct >= 80);
});

test('equipmentCaveat: barbell none, cable and machine warned', () => {
  assert.equal(equipmentCaveat('barbell'), null);
  assert.match(equipmentCaveat('cable') ?? '', /Cable/);
  assert.match(equipmentCaveat('machine') ?? '', /Machine/);
  assert.match(equipmentCaveat('dumbbell') ?? '', /rough guide/);
});

test('fitQuality bands', () => {
  assert.equal(fitQuality(0.97), 'good');
  assert.equal(fitQuality(0.92), 'fair');
  assert.equal(fitQuality(0.8), 'poor');
});
