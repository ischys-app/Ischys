/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createWatchSaveLog } from './watchSave.ts';

/** A log on a clock the test moves by hand. */
function logAt(start: number) {
  const clock = { now: start };
  return { clock, log: createWatchSaveLog(() => clock.now) };
}

test('a confirmation that landed since the finish began counts at once', async () => {
  const { clock, log } = logAt(1_000);
  clock.now = 1_200;
  log.note({ action: 'workoutSaved', uuid: 'u1' });
  assert.equal(await log.wait(1_000, 5), true);
  assert.equal(log.uuid, 'u1');
});

test('a confirmation from before the finish began does not count', async () => {
  // The last workout's, still on record when the next one finishes.
  const { clock, log } = logAt(1_000);
  log.note({ action: 'workoutSaved', uuid: 'old' });
  clock.now = 60_000;
  assert.equal(await log.wait(60_000, 5), false);
});

test('a confirmation arriving during the wait ends it', async () => {
  const { clock, log } = logAt(1_000);
  const waiting = log.wait(1_000, 5_000);
  clock.now = 1_500;
  log.note({ action: 'workoutSaved', uuid: 'u1' });
  assert.equal(await waiting, true);
});

test('no confirmation in time resolves false', async () => {
  const { log } = logAt(1_000);
  assert.equal(await log.wait(1_000, 5), false);
});

test('only workoutSaved is a confirmation', async () => {
  const { log } = logAt(1_000);
  log.note({ action: 'end' });
  log.note({ action: 'logSet' });
  assert.equal(await log.wait(1_000, 5), false);
});

test('a confirmation without a usable uuid still confirms, with no uuid', async () => {
  // A Watch build from before the uuid was sent.
  const { log } = logAt(1_000);
  log.note({ action: 'workoutSaved' });
  assert.equal(await log.wait(1_000, 5), true);
  assert.equal(log.uuid, null);
  log.note({ action: 'workoutSaved', uuid: '' });
  assert.equal(log.uuid, null);
});

test('a confirmation buffered before JS was listening counts for the finish drained with it', async () => {
  // Cold launch: the Watch's finish request and its "saved" both arrived
  // before anything subscribed. Whichever order they were buffered in, the
  // finish applied from that drain must find the confirmation.
  for (const actions of [
    [{ action: 'end' }, { action: 'workoutSaved', uuid: 'u1' }],
    [{ action: 'workoutSaved', uuid: 'u1' }, { action: 'end' }],
  ]) {
    const { clock, log } = logAt(5_000);
    const heardAt = log.noteDrained(actions, 5_000);
    // The finish itself begins later, once the active workout has been read.
    clock.now = 5_400;
    assert.equal(await log.wait(heardAt, 5), true);
    assert.equal(log.uuid, 'u1');
  }
});

test('a stale buffered confirmation does not count for a later finish', async () => {
  // Drained at launch with no finish beside it: it belongs to a workout that
  // is already over. The next workout's finish must not take it as its own.
  const { clock, log } = logAt(5_000);
  log.noteDrained([{ action: 'workoutSaved', uuid: 'old' }], 5_000);
  clock.now = 3_600_000;
  assert.equal(await log.wait(3_600_000, 5), false);
});

test('a drain with no confirmation in it records none', async () => {
  const { log } = logAt(5_000);
  const heardAt = log.noteDrained([{ action: 'end' }], 5_000);
  assert.equal(heardAt, 5_000);
  assert.equal(await log.wait(heardAt, 5), false);
});

test('an older confirmation does not replace a newer one', async () => {
  // A live confirmation can land between the native drain and its result
  // being recorded. The buffered one is older and must not take its place.
  const { clock, log } = logAt(5_000);
  clock.now = 5_100;
  log.note({ action: 'workoutSaved', uuid: 'live' });
  log.noteDrained([{ action: 'workoutSaved', uuid: 'buffered' }], 5_000);
  assert.equal(log.uuid, 'live');
  assert.equal(await log.wait(5_050, 5), true);
});

test('a profile switch forgets the confirmation, but a waiting finish still hears the next one', async () => {
  const { clock, log } = logAt(1_000);
  clock.now = 1_200;
  log.note({ action: 'workoutSaved', uuid: 'u1' });
  log.forget();
  assert.equal(log.uuid, null);
  assert.equal(await log.wait(1_000, 5), false);
  const waiting = log.wait(1_000, 5_000);
  log.forget();
  clock.now = 1_500;
  log.note({ action: 'workoutSaved', uuid: 'u2' });
  assert.equal(await waiting, true);
  assert.equal(log.uuid, 'u2');
});

test('the Watch reporting a failed save ends the wait at once, unsaved (#167)', async () => {
  const { clock, log } = logAt(1_000);
  const waiting = log.wait(1_000, 60_000);
  clock.now = 1_500;
  log.note({ action: 'workoutSaveFailed' });
  assert.equal(await waiting, false);
});

test('a failure reported since the finish began counts for a wait that starts later', async () => {
  const { clock, log } = logAt(1_000);
  clock.now = 1_500;
  log.note({ action: 'workoutSaveFailed' });
  const started = Date.now();
  assert.equal(await log.wait(1_000, 60_000), false);
  assert.ok(Date.now() - started < 1_000);
});

test('a failure from before the finish began does not end its wait', async () => {
  const { clock, log } = logAt(1_000);
  log.note({ action: 'workoutSaveFailed' });
  clock.now = 2_000;
  const waiting = log.wait(1_500, 5_000);
  log.note({ action: 'workoutSaved', uuid: 'u2' });
  assert.equal(await waiting, true);
});

test('a save confirmed after a reported failure counts', async () => {
  const { clock, log } = logAt(1_000);
  clock.now = 1_200;
  log.note({ action: 'workoutSaveFailed' });
  clock.now = 1_400;
  log.note({ action: 'workoutSaved', uuid: 'u3' });
  assert.equal(await log.wait(1_000, 5), true);
});

test('a failure the Watch reported long ago, delivered late, does not end a new wait (#167)', async () => {
  // Sent live and lost, then queued: it reaches the phone only as the next
  // workout finishes, and is about the last one.
  const { clock, log } = logAt(1_000);
  clock.now = 600_000;
  const waiting = log.wait(600_000, 60_000);
  log.note({ action: 'workoutSaveFailed', sentAt: 2_000 });
  // Still waiting: this finish's own save then ends it.
  clock.now = 600_100;
  log.note({ action: 'workoutSaved', uuid: 'u4' });
  assert.equal(await waiting, true);
});

test('a failure sent for this finish counts, with the clocks a little apart', async () => {
  const { clock, log } = logAt(1_000);
  clock.now = 10_000;
  const waiting = log.wait(10_000, 60_000);
  clock.now = 12_000;
  // The Watch's clock a few seconds behind the phone's.
  log.note({ action: 'workoutSaveFailed', sentAt: 8_000 });
  assert.equal(await waiting, false);
});

test('the same failure heard twice (live and queued) is one failure', async () => {
  const { clock, log } = logAt(1_000);
  clock.now = 2_000;
  log.note({ action: 'workoutSaveFailed', sentAt: 2_000 });
  clock.now = 3_000;
  log.note({ action: 'workoutSaved', uuid: 'u5' });
  clock.now = 4_000;
  log.note({ action: 'workoutSaveFailed', sentAt: 2_000 });
  assert.equal(await log.wait(1_500, 5), true);
});

test('the same save heard again during a later finish does not count for it', async () => {
  // Sent live and also queued: the queued copy of the last workout's save
  // reaches the phone as the next workout finishes.
  const { clock, log } = logAt(1_000);
  clock.now = 2_000;
  log.note({ action: 'workoutSaved', uuid: 'last' });
  clock.now = 600_000;
  const waiting = log.wait(600_000, 50);
  log.note({ action: 'workoutSaved', uuid: 'last' });
  assert.equal(await waiting, false);
});
