import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  defaultRange,
  earliestStart,
  inRange,
  rangeStart,
  rangeText,
  singleWorkoutText,
  workoutText,
  type ShareExercise,
  type ShareSet,
  type ShareWorkout,
} from './shareText.ts';
import { weightLabel } from './units.ts';
import { fmtLongDay, fmtMonthNames, fmtShortDay } from '../lib/format.ts';

// Wed 16 Dec 2026, 09:00 local.
const NOW = new Date(2026, 11, 16, 9, 0);

const set = (p: Partial<ShareSet>): ShareSet => ({
  type: 'normal', weightKg: null, reps: null, done: true, isPr: false, rpe: null, ...p,
});
const ex = (p: Partial<ShareExercise>): ShareExercise => ({
  name: 'Bench Press', note: null, kind: 'weighted', sets: [], ...p,
});
const wo = (startedAt: Date, p: Partial<ShareWorkout> = {}): ShareWorkout => ({
  id: String(startedAt.getTime()), name: 'Upper A', startedAt: startedAt.getTime(),
  durationSeconds: 4320, notes: null, exercises: [], ...p,
});

/** The lines of a one-exercise workout that follow the exercise name. */
function setLines(e: ShareExercise, unit: 'kg' | 'lb' = 'kg', lang: 'en' | 'es' = 'en'): string[] {
  const text = workoutText(wo(NOW, { exercises: [e] }), unit, lang);
  const lines = text.split('\n');
  const at = lines.indexOf(e.name);
  return at < 0 ? [] : lines.slice(at + 1).filter((l) => l.startsWith('  '));
}

// ---- ranges ----

test('rangeStart: local midnight today, ISO Monday, the 1st', () => {
  assert.deepEqual(rangeStart('today', NOW), new Date(2026, 11, 16));
  assert.deepEqual(rangeStart('week', NOW), new Date(2026, 11, 14));
  assert.deepEqual(rangeStart('month', NOW), new Date(2026, 11, 1));
});

test('earliestStart: a week that began in the previous month reaches back to its Monday', () => {
  assert.deepEqual(earliestStart(new Date(2026, 11, 2, 9)), new Date(2026, 10, 30));
  assert.deepEqual(earliestStart(NOW), new Date(2026, 11, 1));
});

test('inRange: midnight counts as today, a minute before does not', () => {
  const atMidnight = wo(new Date(2026, 11, 16, 0, 0));
  const lastNight = wo(new Date(2026, 11, 15, 23, 59));
  assert.deepEqual(inRange([atMidnight, lastNight], 'today', NOW), [atMidnight]);
});

test('inRange: oldest first whatever the input order', () => {
  const mon = wo(new Date(2026, 11, 14, 18));
  const wed = wo(new Date(2026, 11, 16, 7));
  assert.deepEqual(inRange([wed, mon], 'week', NOW), [mon, wed]);
});

test('defaultRange: today, else this week, else this month', () => {
  assert.equal(defaultRange([wo(new Date(2026, 11, 16, 7))], NOW), 'today');
  assert.equal(defaultRange([wo(new Date(2026, 11, 14, 7))], NOW), 'week');
  assert.equal(defaultRange([wo(new Date(2026, 11, 3, 7))], NOW), 'month');
  assert.equal(defaultRange([], NOW), 'month');
});

// ---- set lines ----

test('set line: warm-up', () => {
  assert.deepEqual(setLines(ex({ sets: [set({ type: 'warmup', weightKg: 60, reps: 8 })] })), ['  W  60 kg × 8']);
});

test('set line: working set with RPE and PR', () => {
  assert.deepEqual(
    setLines(ex({ sets: [set({ weightKg: 90, reps: 5, rpe: 8.5, isPr: true })] })),
    ['  1  90 kg × 5 · RPE 8.5 · PR'],
  );
});

test('set line: bodyweight without and with added load', () => {
  const e = ex({ name: 'Pull-up', kind: 'bodyweight', sets: [set({ reps: 10 }), set({ weightKg: 7.5, reps: 8 })] });
  assert.deepEqual(setLines(e), ['  1  bodyweight × 10', '  2  bodyweight +7.5 kg × 8']);
});

test('set line: weighted set with no weight shows reps only', () => {
  assert.deepEqual(setLines(ex({ sets: [set({ reps: 12 })] })), ['  1  12 reps']);
});

test('set line: weighted set with no reps shows the weight only', () => {
  assert.deepEqual(setLines(ex({ sets: [set({ weightKg: 100 })] })), ['  1  100 kg']);
});

test('set line: a set with neither weight nor reps is left out', () => {
  assert.deepEqual(setLines(ex({ sets: [set({}), set({ weightKg: 50, reps: 5 })] })), ['  1  50 kg × 5']);
});

test('set line: unfinished sets are left out and take no working-set number', () => {
  const e = ex({ sets: [set({ weightKg: 80, reps: 5, done: false }), set({ weightKg: 80, reps: 5 })] });
  assert.deepEqual(setLines(e), ['  1  80 kg × 5']);
});

test('an exercise with no finished sets is left out', () => {
  const text = workoutText(
    wo(NOW, { exercises: [ex({ name: 'Skipped Fly', sets: [set({ weightKg: 20, reps: 10, done: false })] }), ex({ sets: [set({ weightKg: 60, reps: 5 })] })] }),
    'kg', 'en',
  );
  assert.ok(!text.includes('Skipped Fly'));
  assert.ok(text.includes('Bench Press'));
});

test('weights follow the language and the unit', () => {
  assert.deepEqual(setLines(ex({ sets: [set({ weightKg: 87.5, reps: 5 })] }), 'kg', 'es'), ['  1  87,5 kg × 5']);
  assert.deepEqual(
    setLines(ex({ sets: [set({ weightKg: 87.5, reps: 5 })] }), 'lb'),
    [`  1  ${weightLabel(87.5, 'lb', 'en')} lb × 5`],
  );
});

// ---- workout block ----

test('workout header: date, name, duration over and under an hour', () => {
  const mon = new Date(2026, 11, 14, 18);
  assert.equal(workoutText(wo(mon), 'kg', 'en').split('\n')[0], `## ${fmtShortDay(mon, 'en')} · Upper A · 1h 12m`);
  assert.equal(workoutText(wo(mon, { durationSeconds: 3480 }), 'kg', 'en').split('\n')[0], `## ${fmtShortDay(mon, 'en')} · Upper A · 58m`);
  assert.equal(workoutText(wo(mon, { durationSeconds: 3900 }), 'kg', 'en').split('\n')[0], `## ${fmtShortDay(mon, 'en')} · Upper A · 1h 05m`);
});

test('workout note follows the header; absent when null', () => {
  const withNote = workoutText(wo(NOW, { notes: 'Shoulder tight.' }), 'kg', 'en').split('\n');
  assert.equal(withNote[1], 'Note: Shoulder tight.');
  const without = workoutText(wo(NOW, { exercises: [ex({ sets: [set({ weightKg: 60, reps: 5 })] })] }), 'kg', 'en');
  assert.ok(!without.includes('Note:'));
});

test('exercise note sits under the exercise name', () => {
  const text = workoutText(wo(NOW, { exercises: [ex({ note: 'Paused reps.', sets: [set({ weightKg: 60, reps: 5 })] })] }), 'kg', 'en');
  const lines = text.split('\n');
  assert.equal(lines[lines.indexOf('Bench Press') + 1], 'Note: Paused reps.');
});

// ---- range text ----

test('rangeText this week: title, span and count, legend, blank-line separated workouts', () => {
  const mon = wo(new Date(2026, 11, 14, 18), { exercises: [ex({ sets: [set({ weightKg: 60, reps: 5 })] }), ex({ name: 'Row', sets: [set({ weightKg: 50, reps: 8 })] })] });
  const wed = wo(new Date(2026, 11, 16, 7), { name: 'Lower A', exercises: [ex({ name: 'Squat', sets: [set({ weightKg: 100, reps: 5 })] })] });
  const text = rangeText([wed, mon], 'week', NOW, 'kg', 'en');
  const lines = text.split('\n');
  assert.equal(lines[0], 'Ischys · This week');
  assert.equal(lines[1], `${fmtShortDay(new Date(2026, 11, 14), 'en')} – ${fmtLongDay(NOW, 'en')} · 2 workouts`);
  assert.equal(lines[2], 'Sets: W warm-up, D drop set, F to failure; numbered sets are working sets.');
  assert.equal(lines[3], '');
  assert.ok(lines[4].startsWith('## ') && lines[4].includes('Upper A'));
  assert.equal(
    text,
    [lines[0], lines[1], lines[2], '', workoutText(mon, 'kg', 'en'), '', workoutText(wed, 'kg', 'en')].join('\n'),
  );
  // exercises inside a workout are separated by one blank line
  assert.ok(workoutText(mon, 'kg', 'en').includes('  1  60 kg × 5\n\nRow'));
});

test('rangeText today: no span, singular count', () => {
  const lines = rangeText([wo(new Date(2026, 11, 16, 7))], 'today', NOW, 'kg', 'en').split('\n');
  assert.equal(lines[0], 'Ischys · Today');
  assert.equal(lines[1], `${fmtLongDay(NOW, 'en')} · 1 workout`);
});

test('rangeText this month: titled with the month name', () => {
  const lines = rangeText([wo(new Date(2026, 11, 3, 7))], 'month', NOW, 'kg', 'en').split('\n');
  assert.equal(lines[0], `Ischys · ${fmtMonthNames('en')[11]}`);
});

test('rangeText follows the language for its copy', () => {
  const lines = rangeText([wo(new Date(2026, 11, 16, 7))], 'today', NOW, 'kg', 'es').split('\n');
  assert.equal(lines[0], 'Ischys · Hoy');
  assert.ok(lines[2].startsWith('Series:'));
});

test('singleWorkoutText: title with the date, the legend, then the workout', () => {
  const mon = wo(new Date(2026, 11, 14, 18), { exercises: [ex({ sets: [set({ weightKg: 60, reps: 5 })] })] });
  const text = singleWorkoutText(mon, 'kg', 'en');
  assert.equal(
    text,
    [`Ischys · ${fmtLongDay(new Date(2026, 11, 14, 18), 'en')}`, 'Sets: W warm-up, D drop set, F to failure; numbered sets are working sets.', '', workoutText(mon, 'kg', 'en')].join('\n'),
  );
});
