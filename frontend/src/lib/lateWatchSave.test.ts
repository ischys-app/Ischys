/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  LATE_SAVE_KEEP_MS,
  afterOwnRemoval,
  lateSaveStep,
  parseLateSaves,
  rememberLateSave,
  watchSaveFrom,
  type LateSave,
  type LateSaveCandidate,
} from './lateWatchSave.ts';

const MIN = 60_000;
const start = 1_700_000_000_000;
const end = start + 60 * MIN;

/** The Watch's recording of a workout: begins a moment after it, ends with it. */
const save: LateSave = { uuid: 'W', startedAt: start + 4_000, endedAt: end - 2_000, heardAt: end + 30_000 };

const phoneCopy = (over: Partial<LateSaveCandidate> = {}): LateSaveCandidate => ({
  id: 'w1',
  entry: { uuid: 'P', writer: 'phone' },
  startedAt: start,
  endedAt: end,
  ...over,
});

// --- reading the Watch's message -------------------------------------------

test('a save that says when its recording ran is one a late phone copy can be matched to', () => {
  assert.deepEqual(
    watchSaveFrom({ action: 'workoutSaved', uuid: 'W', startedAt: start, endedAt: end }, end + 5),
    { uuid: 'W', startedAt: start, endedAt: end, heardAt: end + 5 },
  );
});

test('a save from a Watch build that sends no times is never matched', () => {
  // Without the recording's own window nothing says which workout it is.
  assert.equal(watchSaveFrom({ action: 'workoutSaved', uuid: 'W' }, end), null);
});

test('a save with no UUID is never matched', () => {
  assert.equal(watchSaveFrom({ action: 'workoutSaved', startedAt: start, endedAt: end }, end), null);
});

test('a save whose recording has no length is never matched', () => {
  assert.equal(
    watchSaveFrom({ action: 'workoutSaved', uuid: 'W', startedAt: end, endedAt: end }, end),
    null,
  );
});

test('anything but a save is not one', () => {
  assert.equal(watchSaveFrom({ action: 'workoutSaveFailed' }, end), null);
});

// --- keeping it until it can be dealt with -----------------------------------

test('the same save heard twice (live and queued) is kept once', () => {
  const once = rememberLateSave([], save, save.heardAt);
  const twice = rememberLateSave(once, { ...save, heardAt: save.heardAt + 1_000 }, save.heardAt + 1_000);
  assert.equal(twice.length, 1);
  assert.equal(twice[0].heardAt, save.heardAt);
});

test('a save kept past its time is dropped', () => {
  const kept = rememberLateSave([], save, save.heardAt);
  const later = { ...save, uuid: 'W2', heardAt: save.heardAt + LATE_SAVE_KEEP_MS + 1 };
  assert.deepEqual(
    rememberLateSave(kept, later, later.heardAt).map((s) => s.uuid),
    ['W2'],
  );
});

test('what was stored reads back; anything unreadable reads as nothing', () => {
  const stored = JSON.stringify(rememberLateSave([], save, save.heardAt));
  assert.deepEqual(parseLateSaves(stored), [save]);
  assert.deepEqual(parseLateSaves(null), []);
  assert.deepEqual(parseLateSaves('not json'), []);
  assert.deepEqual(parseLateSaves('[{"uuid":"x"}]'), []);
});

// --- which workout's phone copy it is ------------------------------------------

test("the Watch's save of a workout the phone also wrote takes the phone's copy back", () => {
  assert.deepEqual(lateSaveStep(save, [phoneCopy()]), { kind: 'remove', workoutId: 'w1', uuid: 'P' });
});

test('a workout whose entry is the Watch recording already is settled', () => {
  assert.deepEqual(
    lateSaveStep(save, [phoneCopy({ entry: { uuid: 'W', writer: 'watch' } })]),
    { kind: 'settled' },
  );
});

test("a Watch-written entry is never taken back, whatever its time", () => {
  assert.deepEqual(
    lateSaveStep(save, [phoneCopy({ entry: { uuid: 'X', writer: 'watch' } })]),
    { kind: 'wait' },
  );
});

test("the recording's own UUID is never taken back, even recorded as the phone's", () => {
  assert.deepEqual(
    lateSaveStep(save, [phoneCopy({ entry: { uuid: 'W', writer: 'phone' } })]),
    { kind: 'settled' },
  );
});

test('a phone entry with no UUID on record is left alone', () => {
  assert.deepEqual(lateSaveStep(save, [phoneCopy({ entry: { uuid: null, writer: 'phone' } })]), {
    kind: 'wait',
  });
});

test('a workout at another time is not the one the Watch saved', () => {
  assert.deepEqual(
    lateSaveStep(save, [phoneCopy({ startedAt: start + 3 * 60 * MIN, endedAt: end + 3 * 60 * MIN })]),
    { kind: 'wait' },
  );
});

test('a recording that covers only a sliver of the workout is not its', () => {
  // The Watch ended its own session ten minutes in; the workout went on.
  const short = { ...save, endedAt: start + 10 * MIN };
  assert.deepEqual(lateSaveStep(short, [phoneCopy()]), { kind: 'wait' });
});

test('a workout that covers only a sliver of the recording is not its', () => {
  assert.deepEqual(lateSaveStep(save, [phoneCopy({ endedAt: start + 10 * MIN })]), {
    kind: 'wait',
  });
});

test('back-to-back workouts touching the recording at an edge are not its', () => {
  assert.deepEqual(lateSaveStep(save, [phoneCopy({ startedAt: end, endedAt: end + 60 * MIN })]), {
    kind: 'wait',
  });
});

test('two workouts that could both be it: neither is touched', () => {
  assert.deepEqual(
    lateSaveStep(save, [phoneCopy(), phoneCopy({ id: 'w2', entry: { uuid: 'P2', writer: 'phone' } })]),
    { kind: 'wait' },
  );
});

test('no phone entry yet (the finish is still writing it): wait for one', () => {
  assert.deepEqual(lateSaveStep(save, [phoneCopy({ entry: null })]), { kind: 'wait' });
});

// --- once the removal has been tried -----------------------------------------

test("the phone's copy deleted: the recording becomes the workout's entry", () => {
  assert.deepEqual(afterOwnRemoval('removed', 'W'), { entry: { uuid: 'W', writer: 'watch' }, done: true });
});

test("the phone's copy already gone: the recording is the entry all the same", () => {
  assert.deepEqual(afterOwnRemoval('missing', 'W'), { entry: { uuid: 'W', writer: 'watch' }, done: true });
});

test('an entry Health says the phone did not write is left, and recorded as the Watch\'s', () => {
  assert.deepEqual(afterOwnRemoval('notOurs', 'W'), { entry: 'keepAsWatch', done: true });
});

test('Health could not answer (a locked phone): tried again later', () => {
  assert.deepEqual(afterOwnRemoval('failed', 'W'), { entry: null, done: false });
  assert.deepEqual(afterOwnRemoval('unavailable', 'W'), { entry: null, done: false });
});
