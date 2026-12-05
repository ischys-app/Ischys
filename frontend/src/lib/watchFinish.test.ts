/** Run with: npm test */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  claimWatchFinish,
  completedByWatch,
  completesWorkout,
  finishRequestId,
  finishVerdict,
  phoneFinishFallback,
  phoneFinishPlan,
  WATCH_SAVE_AFTER_HANDOFF_MS,
  watchMayHaveSaved,
  notifyWatchFinished,
  onWatchFinished,
  releaseAllWatchFinishClaims,
  routeWatchFinish,
  screenHoldsWatchFinish,
  watchAwaitingFinish,
  WATCH_VERDICT_TIMEOUT_MS,
  watchSaveWaitMs,
  withFinishVerdict,
} from './watchFinish.ts';

beforeEach(() => releaseAllWatchFinishClaims());

test('routes end to the workout screen while it is mounted', () => {
  claimWatchFinish('w1');
  assert.equal(routeWatchFinish('end', 'w1'), 'screen');
});

test('routes end to the fallback when no screen is mounted', () => {
  assert.equal(routeWatchFinish('end', 'w1'), 'fallback');
});

test('routes end to the fallback when the screen is mounted for a different workout', () => {
  claimWatchFinish('w-other');
  assert.equal(routeWatchFinish('end', 'w1'), 'fallback');
});

test('routes end to the fallback once the screen has unmounted', () => {
  const release = claimWatchFinish('w1');
  release();
  assert.equal(routeWatchFinish('end', 'w1'), 'fallback');
});

test('a stale release does not clear a newer claim', () => {
  const staleRelease = claimWatchFinish('w1');
  claimWatchFinish('w2');
  staleRelease();
  assert.equal(routeWatchFinish('end', 'w2'), 'screen');
});

test('routes discard the same way as end', () => {
  assert.equal(routeWatchFinish('discard', 'w1'), 'fallback');
  claimWatchFinish('w1');
  assert.equal(routeWatchFinish('discard', 'w1'), 'screen');
});

test('ignores actions that do not complete a workout', () => {
  for (const action of ['logSet', 'skipRest', 'addSet', 'requestState', 'startEmpty']) {
    assert.equal(routeWatchFinish(action, 'w1'), 'ignore', action);
  }
});

test('a finish that waited for the app to open is the fallback\'s, mounted screen or not', () => {
  // The app reopened into the workout; its screen never hears a drained action.
  claimWatchFinish('w1');
  assert.equal(routeWatchFinish('end', 'w1', true), 'fallback');
  assert.equal(routeWatchFinish('discard', 'w1', true), 'fallback');
  // Still nothing to do with no workout, or for an action that ends nothing.
  assert.equal(routeWatchFinish('end', null, true), 'ignore');
  assert.equal(routeWatchFinish('logSet', 'w1', true), 'ignore');
});

test('subscribers are told whether the workout was stored or thrown away', () => {
  const seen: string[] = [];
  const off = onWatchFinished((id, completion) => seen.push(`${id}:${completion}`));
  notifyWatchFinished('w1');
  notifyWatchFinished('w2', 'discarded');
  off();
  assert.deepEqual(seen, ['w1:finished', 'w2:discarded']);
});

test('a screen that mounts after the fallback finished can still find out', () => {
  assert.equal(completedByWatch('w1'), null);
  notifyWatchFinished('w1');
  notifyWatchFinished('w2', 'discarded');
  assert.equal(completedByWatch('w1'), 'finished');
  assert.equal(completedByWatch('w2'), 'discarded');
  assert.equal(completedByWatch('w3'), null);
});

test('ignores end when no workout is active', () => {
  assert.equal(routeWatchFinish('end', null), 'ignore');
});

test('tells subscribers which workout the fallback finished', () => {
  const seen: string[] = [];
  onWatchFinished((id) => seen.push(id));
  notifyWatchFinished('w1');
  assert.deepEqual(seen, ['w1']);
});

test('stops notifying a subscriber that unsubscribed', () => {
  const seen: string[] = [];
  const off = onWatchFinished((id) => seen.push(id));
  off();
  notifyWatchFinished('w1');
  assert.deepEqual(seen, []);
});

test('one throwing subscriber does not stop the others', () => {
  const seen: string[] = [];
  onWatchFinished(() => {
    throw new Error('screen already unmounted');
  });
  onWatchFinished((id) => seen.push(id));
  notifyWatchFinished('w1');
  assert.deepEqual(seen, ['w1']);
});

test('only Finish and Discard complete a workout', () => {
  assert.equal(completesWorkout('end'), true);
  assert.equal(completesWorkout('discard'), true);
  for (const action of ['logSet', 'requestState', 'workoutSaved', 'addSet', 'startEmpty', '']) {
    assert.equal(completesWorkout(action), false, action);
    // And what the fallback's turn-taking relies on: these never reach a finish.
    assert.equal(routeWatchFinish(action, 'w1'), 'ignore', action);
  }
});

// --- the finish handshake (#95) ----------------------------------------------

test('a Finish from a Watch that waits for the outcome carries its request id', () => {
  assert.equal(finishRequestId({ action: 'end', finishId: 'f1' }), 'f1');
});

test('a Finish from a Watch that does not wait has no request id', () => {
  // A Watch build from before the handshake, or one that could not reach the
  // phone and has already ended and saved.
  assert.equal(finishRequestId({ action: 'end' }), null);
  assert.equal(finishRequestId({ action: 'end', finishId: '' }), null);
  assert.equal(finishRequestId({ action: 'end', finishId: 7 }), null);
});

test('only a Finish is ever answered', () => {
  assert.equal(finishRequestId({ action: 'discard', finishId: 'f1' }), null);
  assert.equal(finishRequestId({ action: 'logSet', finishId: 'f1' }), null);
});

test('the outcome names the request it answers', () => {
  assert.deepEqual(finishVerdict('finished', 'f1'), { finishVerdict: 'finished', finishId: 'f1' });
  assert.deepEqual(finishVerdict('failed', 'f1'), { finishVerdict: 'failed', finishId: 'f1' });
});

test('a Watch that is not waiting is sent no outcome', () => {
  assert.equal(finishVerdict('finished', null), null);
  assert.equal(finishVerdict('failed', null), null);
});

test('a failed finish sends the outcome with the state that puts the Watch back', () => {
  const state = { screen: 'session', exerciseName: 'Squat' };
  assert.deepEqual(withFinishVerdict(state, 'failed', 'f1'), {
    screen: 'session',
    exerciseName: 'Squat',
    finishVerdict: 'failed',
    finishId: 'f1',
  });
  // The state it was given is what later pushes reuse: it must not be marked.
  assert.deepEqual(state, { screen: 'session', exerciseName: 'Squat' });
});

test('a Watch that is not waiting gets the state alone, as before', () => {
  const state = { screen: 'session' };
  assert.equal(withFinishVerdict(state, 'failed', null), state);
  assert.equal(withFinishVerdict(null, 'failed', null), null);
});

test('with no state to show, a waiting Watch still gets the outcome', () => {
  assert.deepEqual(withFinishVerdict(null, 'failed', 'f1'), {
    finishVerdict: 'failed',
    finishId: 'f1',
  });
});

test('the phone outwaits a Watch that is itself waiting for the outcome', () => {
  // The Watch saves only after the outcome reaches it, or after giving up on
  // one. Its confirmation must still land inside the phone's wait, or the
  // phone writes a second Health entry.
  assert.equal(watchSaveWaitMs(false), 10_000);
  assert.ok(watchSaveWaitMs(true) >= WATCH_VERDICT_TIMEOUT_MS + 10_000);
});

test('a mounted workout screen holds the Watch finish; none does once it is gone', () => {
  // What the fallback checks before answering a Watch when it could not even
  // read which workout is active: a mounted screen answers for itself.
  assert.equal(screenHoldsWatchFinish(), false);
  const release = claimWatchFinish('w1');
  assert.equal(screenHoldsWatchFinish(), true);
  release();
  assert.equal(screenHoldsWatchFinish(), false);
});

test('a finish the Watch asked for answers that request', () => {
  assert.deepEqual(watchAwaitingFinish(true, 'f1', null), { involved: true, finishId: 'f1' });
});

test('a finish from a Watch that is not waiting involves it, with no one to answer', () => {
  // It ended its own session before asking: it is put back in the workout
  // when the finish fails, but there is no request to answer.
  assert.deepEqual(watchAwaitingFinish(true, null, null), { involved: true, finishId: null });
});

test('a finish started on the phone involves no Watch', () => {
  assert.deepEqual(watchAwaitingFinish(false, null, null), { involved: false, finishId: null });
});

test('a Watch that asked while a phone finish was in flight is answered', () => {
  // Finish tapped on the phone, then on the Watch during the write. The second
  // call is turned away, but the Watch is waiting on it all the same.
  assert.deepEqual(watchAwaitingFinish(false, null, 'f2'), { involved: true, finishId: 'f2' });
});

test('the request that arrived last is the one the Watch is waiting on', () => {
  // The Watch waits on one request at a time, so a second id means it gave up
  // on the first and asked again.
  assert.deepEqual(watchAwaitingFinish(true, 'f1', 'f2'), { involved: true, finishId: 'f2' });
});

test('a Watch the phone saw recording may have saved', () => {
  assert.equal(watchMayHaveSaved({ seenRecording: true, ios: true, watchAppInstalled: false }), true);
});

test('an installed Watch app may have saved, seen or not (#167)', () => {
  assert.equal(watchMayHaveSaved({ seenRecording: false, ios: true, watchAppInstalled: true }), true);
});

test('no Watch app, nothing seen: the phone is the only writer', () => {
  assert.equal(watchMayHaveSaved({ seenRecording: false, ios: true, watchAppInstalled: false }), false);
});

test('off iOS an installed watch app never saves to Health itself', () => {
  assert.equal(watchMayHaveSaved({ seenRecording: false, ios: false, watchAppInstalled: true }), false);
});

// --- a finish started on the phone (#167) ------------------------------------

test('a Watch that says it is saving is the one writer: the phone waits for it', () => {
  assert.deepEqual(phoneFinishPlan('watchSaves'), {
    waitMs: WATCH_SAVE_AFTER_HANDOFF_MS,
    recheck: true,
  });
});

test('a Watch with no session to save leaves the phone to write at once', () => {
  // Still rechecked: a Watch that closed its own session a moment ago holds
  // none, yet its save of that recording can still be on its way.
  assert.deepEqual(phoneFinishPlan('noSession'), { waitMs: null, recheck: true });
});

test('no Watch at all: the phone writes at once', () => {
  assert.deepEqual(phoneFinishPlan('none'), { waitMs: null, recheck: false });
});

test('a Watch that could not be told now is not waited for: it was told to discard', () => {
  // The command was queued (unreachable, the send failed, or no answer in
  // time), and it tells the Watch to throw its recording away, because the
  // phone writes now. A queued discard landing after a save is the one way
  // left to two entries, so the recheck still runs.
  assert.deepEqual(phoneFinishPlan('queued'), { waitMs: null, recheck: true });
});

test('the wait for a Watch that said it is saving outlasts its own end and save', () => {
  // The Watch ends its session (HealthKit confirms in ~2s, `SessionEnd.timeout`
  // gives up at 6s), closes the recording and saves it, then confirms. A wait
  // shorter than that wrote a second entry.
  assert.ok(WATCH_SAVE_AFTER_HANDOFF_MS >= 30_000);
});

test('a phone that will write tells an unreachable Watch to discard', () => {
  assert.equal(phoneFinishFallback(true), 'discard');
});

test('a phone that will not write leaves an unreachable Watch to save, as before', () => {
  // Health not connected on the phone, writing turned off, or not allowed:
  // the Watch's recording is the only entry there will be.
  assert.equal(phoneFinishFallback(false), 'stop');
});
