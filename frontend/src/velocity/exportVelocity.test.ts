/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCsv, parseWorkoutCsv, toWorkoutCsv, CSV_COLUMNS } from '../data/workoutCsv.ts';
import { toBackupJson } from '../data/backupJson.ts';
import { parseStoredReps, VELOCITY_CSV_COLUMNS, velocityCsvCells, velocityJson } from './exportVelocity.ts';
import type { VelocityRep } from './logic.ts';

const rep = (n: number, mean: number, extra: Partial<VelocityRep> = {}): VelocityRep => ({
  deviceRepId: n,
  repNumber: n,
  meanVelocity: mean,
  peakVelocity: mean + 0.4,
  romMm: 500,
  peakHeight: 300,
  duration: 900,
  at: Date.UTC(2026, 6, 10, 9, 0, n),
  ...extra,
});

const reps = [rep(1, 0.8), rep(2, 0.76), rep(3, 0.5, { excluded: true }), rep(4, 0.64)];

test('CSV cells summarise the kept reps', () => {
  const cells = velocityCsvCells(reps);
  assert.equal(cells.length, VELOCITY_CSV_COLUMNS.length);
  const byCol = Object.fromEntries(VELOCITY_CSV_COLUMNS.map((c, i) => [c, cells[i]]));
  assert.equal(byCol.velocity_reps, '3');
  assert.equal(byCol.mean_velocity_best_ms, '0.80');
  assert.equal(byCol.mean_velocity_last_ms, '0.64');
  assert.equal(byCol.velocity_loss_pct, '20');
  assert.equal(byCol.rom_avg_cm, '50');
  assert.equal(byCol.pkh_avg_pct, '60');
  assert.equal(byCol.rep_mean_velocities_ms, '0.80;0.76;0.64');
  assert.equal(byCol.rep_peak_velocities_ms, '1.20;1.16;1.04');
});

test('a set without sensor reps has blank velocity cells', () => {
  assert.deepEqual(velocityCsvCells(undefined), VELOCITY_CSV_COLUMNS.map(() => ''));
  assert.deepEqual(velocityCsvCells([]), VELOCITY_CSV_COLUMNS.map(() => ''));
});

test('CSV export carries the velocity columns and still imports', () => {
  const startedAt = new Date(2026, 6, 10, 9, 0).getTime();
  const csv = toWorkoutCsv([
    {
      name: 'Legs', startedAt, endedAt: startedAt + 3600_000, notes: null,
      exercises: [{ name: 'Squat', note: null, supersetGroup: null, sets: [
        { position: 0, type: 'normal', weight: 140, reps: 3, velocity: reps },
        { position: 1, type: 'normal', weight: 140, reps: 3 },
      ] }],
    },
  ]);
  const rows = parseCsv(csv);
  assert.deepEqual(rows[0], [...CSV_COLUMNS, ...VELOCITY_CSV_COLUMNS]);
  assert.equal(rows[1].length, rows[0].length);
  assert.equal(rows[1][rows[0].indexOf('rep_mean_velocities_ms')], '0.80;0.76;0.64');
  assert.equal(rows[2][rows[0].indexOf('velocity_reps')], '');
  const parsed = parseWorkoutCsv(csv);
  assert.deepEqual(parsed.workouts[0].exercises[0].sets, [
    { type: 'normal', weight: 140, reps: 3, rpe: null },
    { type: 'normal', weight: 140, reps: 3, rpe: null },
  ]);
});

test('JSON keeps every rep, marked, with the summary', () => {
  const v = velocityJson(reps);
  assert.ok(v && v.summary);
  assert.equal(v.summary.reps, 3);
  assert.equal(v.summary.velocity_loss_pct, 20);
  assert.equal(v.reps.length, 4);
  assert.equal(v.reps[2].excluded, true);
  assert.equal(v.reps[0].at, '2026-07-10T09:00:01.000Z');
  assert.equal(v.reps[0].video_time_s, null);
  assert.equal(velocityJson([]), undefined);
});

test('JSON backup adds velocity only to sets that have it', () => {
  const text = toBackupJson(
    [{
      id: 'w', name: 'Legs', startedAt: 0, endedAt: null, notes: null, durationSeconds: 0, totalVolume: 0, totalSets: 2, prCount: 0,
      exercises: [{ name: 'Squat', note: null, supersetGroup: null, sets: [
        { position: 0, type: 'normal', weight: 140, reps: 3, done: true, isPr: false, rpe: null, velocity: reps },
        { position: 1, type: 'normal', weight: 140, reps: 3, done: true, isPr: false, rpe: null },
      ] }],
    }],
    { name: 'Me', initials: 'ME' },
  );
  const sets = JSON.parse(text).workouts[0].exercises[0].sets;
  assert.equal(sets[0].velocity.reps.length, 4);
  assert.equal('velocity' in sets[1], false);
});

test('a damaged stored reps cell reads as none', () => {
  assert.deepEqual(parseStoredReps('not json'), []);
  assert.deepEqual(parseStoredReps('{}'), []);
  assert.equal(parseStoredReps(JSON.stringify(reps)).length, 4);
});
