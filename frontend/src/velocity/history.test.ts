import { test } from 'node:test';
import assertStrict from 'node:assert/strict';

import { lastAtWeight as lastAt, type VbtSet as Vs } from './history.ts';

const vs = (workoutId: string, at: number, weightKg: number, v: number[], type = 'normal'): Vs => ({
  setId: `${workoutId}-${weightKg}-${v[0]}`,
  workoutId,
  at,
  weightKg,
  reps: v.length,
  type,
  velReps: v.map((meanVelocity, i) => ({
    deviceRepId: i,
    repNumber: i + 1,
    meanVelocity,
    peakVelocity: meanVelocity + 0.3,
    romMm: 500,
    peakHeight: 0,
    duration: 0,
    at: at + i * 3000,
  })),
});

test('lastAtWeight: latest earlier session at this weight, same kind of set', () => {
  const sets = [
    vs('w1', 1000, 140, [0.6, 0.5]),
    vs('w2', 2000, 140, [0.65, 0.55]),
    vs('w2', 2100, 140, [0.62, 0.5]),
    vs('w2', 2200, 60, [1.1], 'warmup'),
    vs('w3', 3000, 120, [0.8]),
    vs('today', 4000, 140, [0.7]),
  ];
  const last = lastAt(sets, { workoutId: 'today', weightKg: 140.5 });
  assertStrict.ok(last);
  assertStrict.equal(last.workoutId, 'w2');
  assertStrict.equal(last.sets.length, 2);
  assertStrict.equal(lastAt(sets, { workoutId: 'today', weightKg: 60 }), null); // only a warm-up there
  assertStrict.equal(lastAt(sets, { workoutId: 'today', weightKg: 60, warmup: true })?.workoutId, 'w2');
  assertStrict.equal(lastAt(sets, { workoutId: 'today', weightKg: 100 }), null);
});
import assert from 'node:assert/strict';

import { lvProfile, readiness, sessionsAtWeight, velocityOneRmTrend, weightsTrained, type VbtSet } from './history.ts';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1);

let n = 0;
/** A working set: velocities per rep, m/s. */
const set = (workoutId: string, day: number, weightKg: number, vels: number[], extra: Partial<VbtSet> = {}): VbtSet => ({
  setId: `s${++n}`,
  workoutId,
  at: T0 + day * DAY,
  weightKg,
  reps: vels.length,
  type: 'normal',
  velReps: vels.map((v, i) => ({
    deviceRepId: n * 100 + i,
    repNumber: i + 1,
    meanVelocity: v,
    peakVelocity: v + 0.3,
    romMm: 550,
    peakHeight: 0,
    duration: 0,
    at: 0,
  })),
  ...extra,
});

test('sessionsAtWeight: week 1 vs week 2 at 200 kg, different rep counts', () => {
  const sets = [
    set('w1', 0, 200, [0.5, 0.46, 0.42, 0.38]), // 200 x 4
    set('w2', 7, 200, [0.54, 0.5, 0.47, 0.44, 0.4]), // 200 x 5
    set('w2', 7, 150, [0.8]), // other weight, ignored
  ];
  const rows = sessionsAtWeight(sets, 200);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].repsPerSet, [4]);
  assert.equal(rows[0].fastest, 0.5);
  assert.equal(rows[0].average, 0.44);
  assert.equal(rows[0].e1rm, 226.67); // Epley 200 x 4
  assert.equal(rows[0].delta, null);
  assert.equal(rows[1].fastest, 0.54);
  assert.equal(rows[1].average, 0.47);
  assert.equal(rows[1].e1rm, 233.33); // 200 x 5
  assert.deepEqual(rows[1].delta, { fastestPct: 8, averagePct: 6.8, e1rmKg: 6.7 });
});

test('warm-ups count for velocity and readiness, not for rep e1RM', () => {
  const sets = [
    set('w1', 0, 100, [0.9, 0.88], { type: 'warmup' }),
    set('w2', 7, 100, [0.95, 0.9], { type: 'warmup' }),
  ];
  const rows = sessionsAtWeight(sets, 100);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].warmup, true);
  assert.equal(rows[0].e1rm, null);
  assert.equal(rows[1].delta?.fastestPct, 5.6);
  const r = readiness(sets, { workoutId: 't', weightKg: 100, fastest: 0.99, at: T0 + 14 * DAY, warmup: true }, 0.3);
  assert.equal(r?.level, 'push');
  assert.match(r?.message ?? '', /^Warm-up 7% faster/);
});

test('weightsTrained: most sessions first', () => {
  const sets = [set('a', 0, 100, [0.9]), set('b', 1, 100, [0.9]), set('b', 1, 140, [0.6])];
  assert.deepEqual(weightsTrained(sets), [
    { weightKg: 100, sessions: 2 },
    { weightKg: 140, sessions: 1 },
  ]);
});

test('lvProfile: straight line to the minimum velocity threshold', () => {
  // v = 1.5 - 0.006 * load -> 0.3 m/s at 200 kg
  const sets = [set('a', 0, 100, [0.9]), set('a', 0, 150, [0.6]), set('a', 0, 175, [0.45])];
  const p = lvProfile(sets, 0.3);
  assert.ok(p);
  assert.equal(p.oneRm, 200);
  assert.equal(p.loads, 3);
  assert.equal(p.r2, 1);
});

test('lvProfile: null with one load or a rising line', () => {
  assert.equal(lvProfile([set('a', 0, 100, [0.9]), set('a', 0, 100, [0.85])], 0.3), null);
  assert.equal(lvProfile([set('a', 0, 100, [0.5]), set('a', 0, 150, [0.7])], 0.3), null);
});

test('velocityOneRmTrend: one point per session that can be fitted', () => {
  const sets = [
    set('a', 0, 100, [0.9]),
    set('a', 0, 150, [0.6]),
    set('b', 7, 100, [0.96]),
    set('b', 7, 150, [0.66]),
  ];
  const trend = velocityOneRmTrend(sets, 0.3);
  assert.equal(trend.length, 2);
  assert.equal(trend[0].oneRm, 200);
  assert.ok(trend[1].oneRm > 200);
});

test('readiness: faster than the same-weight average says push', () => {
  const hist = [set('a', 0, 140, [0.6, 0.55]), set('b', 7, 140, [0.62, 0.5])];
  const r = readiness(hist, { workoutId: 'today', weightKg: 140, fastest: 0.67, at: T0 + 14 * DAY }, 0.3);
  assert.ok(r);
  assert.equal(r.basis, 'same-weight');
  assert.equal(r.baseline, 0.61);
  assert.equal(r.level, 'push');
  assert.equal(r.pct, 10);
  assert.match(r.message, /10% faster than your 6-week average at 140 kg/);
});

test('readiness: slower says take it easy, much slower says back off', () => {
  const hist = [set('a', 0, 140, [0.6]), set('b', 7, 140, [0.6])];
  const at = T0 + 14 * DAY;
  assert.equal(readiness(hist, { workoutId: 't', weightKg: 140, fastest: 0.56, at }, 0.3)?.level, 'easy');
  assert.equal(readiness(hist, { workoutId: 't', weightKg: 140, fastest: 0.5, at }, 0.3)?.level, 'back-off');
  assert.equal(readiness(hist, { workoutId: 't', weightKg: 140, fastest: 0.61, at }, 0.3)?.level, 'par');
});

test('readiness: falls back to the profile, and needs some history', () => {
  const hist = [set('a', 0, 100, [0.9]), set('a', 0, 150, [0.6])];
  const r = readiness(hist, { workoutId: 't', weightKg: 125, fastest: 0.75, at: T0 + 3 * DAY }, 0.3);
  assert.equal(r?.basis, 'profile');
  assert.equal(r?.level, 'par');
  assert.equal(readiness([], { workoutId: 't', weightKg: 125, fastest: 0.75, at: T0 }, 0.3), null);
  // Only today's own sets: no baseline.
  assert.equal(readiness([set('t', 0, 140, [0.6]), set('t', 0, 140, [0.6])], { workoutId: 't', weightKg: 140, fastest: 0.6, at: T0 + 1 }, 0.3), null);
});
