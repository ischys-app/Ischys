/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SourceEnv } from './calorieSource.ts';
import {
  createCalorieTracker,
  type PhoneSessionStart,
  type PhoneSessionTotals,
  type TrackerBegin,
} from './calorieTracker.ts';

const flush = () => new Promise<void>((r) => setImmediate(r));

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const env26: SourceEnv = {
  platform: 'ios',
  iosMajor: 26,
  phoneSessionSupported: true,
  owner: true,
  healthWritable: true,
  watchAppInstalled: false,
};

const T0 = 1_000_000_000;

function harness(opts: { autoStart?: PhoneSessionStart } = { autoStart: 'started' }) {
  const clock = { now: T0 };
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = [];
  const calls = {
    start: [] as number[],
    stop: [] as number[],
    discard: 0,
  };
  let startD = deferred<PhoneSessionStart>();
  const totals: PhoneSessionTotals = { kcal: 31.5, avgHr: 120, maxHr: 150, lastHrAtMs: null };
  const tracker = createCalorieTracker({
    now: () => clock.now,
    setTimer: (fn, ms) => {
      const h = { fn, ms, cleared: false };
      timers.push(h);
      return h;
    },
    clearTimer: (h) => {
      (h as { cleared: boolean }).cleared = true;
    },
    phone: {
      start: (at) => {
        calls.start.push(at);
        if (opts.autoStart) return Promise.resolve(opts.autoStart);
        return startD.promise;
      },
      stop: async (end) => {
        calls.stop.push(end);
        return totals;
      },
      discard: async () => {
        calls.discard++;
      },
    },
  });
  const fire = () => {
    for (const t of timers.splice(0)) if (!t.cleared) t.fn();
  };
  return {
    clock,
    timers,
    calls,
    tracker,
    fire,
    resolveStart: (r: PhoneSessionStart) => startD.resolve(r),
    resetStart: () => (startD = deferred<PhoneSessionStart>()),
  };
}

function begin(overrides: Partial<TrackerBegin> = {}): TrackerBegin {
  return {
    workoutId: 'w1',
    startedAtMs: T0,
    bodyweightKg: 80,
    env: env26,
    readHr: true,
    watchLaunch: Promise.resolve('skipped'),
    ...overrides,
  };
}

test('no Watch app on iOS 26: starts the phone session at begin', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  assert.deepEqual(h.calls.start, [T0]);
  assert.equal(h.tracker.workoutId(), 'w1');
});

test('begin is idempotent for the same workout (screen remount)', async () => {
  const h = harness();
  h.tracker.begin(begin());
  h.tracker.begin(begin());
  await flush();
  h.tracker.begin(begin());
  await flush();
  assert.equal(h.calls.start.length, 1);
});

test('Watch app installed: waits 30 s, then starts the phone session', async () => {
  const h = harness();
  h.tracker.begin(begin({ env: { ...env26, watchAppInstalled: true }, watchLaunch: Promise.resolve('launched') }));
  await flush();
  h.clock.now = T0 + 29_999;
  h.tracker.current();
  await flush();
  assert.equal(h.calls.start.length, 0);
  assert.equal(h.timers.length, 1);
  assert.equal(h.timers[0].ms, 30_000);
  h.clock.now = T0 + 30_000;
  h.fire();
  await flush();
  assert.equal(h.calls.start.length, 1);
});

test('Watch launch failed → phone session without waiting', async () => {
  const h = harness();
  h.tracker.begin(begin({ env: { ...env26, watchAppInstalled: true }, watchLaunch: Promise.resolve('failed') }));
  await flush();
  assert.equal(h.calls.start.length, 1);
  assert.ok(h.timers.every((t) => t.cleared), 'the 30 s timer is cleared');
});

test('Watch metrics during the wait → watch source, no phone session ever', async () => {
  const h = harness();
  h.tracker.begin(begin({ env: { ...env26, watchAppInstalled: true }, watchLaunch: Promise.resolve('launched') }));
  await flush();
  h.clock.now = T0 + 10_000;
  h.tracker.noteWatchMetrics({ bpm: 110, cal: 5 });
  assert.ok(h.timers.every((t) => t.cleared));
  h.clock.now = T0 + 60_000;
  h.fire();
  await flush();
  assert.equal(h.calls.start.length, 0);
  const end = h.tracker.end(T0 + 60_000);
  assert.equal(end.source, 'watch');
  assert.equal(end.phoneTotals, null);
});

test('handover: Watch metrics while the phone session runs → discard once, source watch', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  h.tracker.noteWatchMetrics({ bpm: 120, cal: 40 });
  h.tracker.noteWatchMetrics({ bpm: 121, cal: 41 });
  await flush();
  assert.equal(h.calls.discard, 1);
  h.tracker.noteWatchMetrics({ bpm: 120, cal: 40 });
  assert.deepEqual(h.tracker.current(), { kcal: 40, estimated: false, bpm: 120 });
  const end = h.tracker.end(T0 + 60_000);
  assert.equal(end.phoneTotals, null, 'the discarded session is not stopped');
  assert.equal(h.calls.stop.length, 0);
});

test('handover during start: Watch metrics before start resolves → discard right after it resolves', async () => {
  const h = harness({});
  h.tracker.begin(begin());
  await flush();
  assert.equal(h.calls.start.length, 1);
  h.tracker.noteWatchMetrics({ bpm: 120, cal: 40 });
  await flush();
  assert.equal(h.calls.discard, 0, 'not while the start is in flight');
  h.resolveStart('started');
  await flush();
  assert.equal(h.calls.discard, 1);

  const f = harness({});
  f.tracker.begin(begin());
  await flush();
  f.tracker.noteWatchMetrics({ bpm: 120, cal: 40 });
  f.resolveStart('failed');
  await flush();
  assert.equal(f.calls.discard, 0);
});

test('phone metrics feed the selection; bpm only when readHr', async () => {
  for (const readHr of [true, false]) {
    const h = harness();
    h.tracker.begin(begin({ readHr }));
    await flush();
    h.clock.now = T0 + 1_800_000; // estimate 100
    h.tracker.notePhoneMetrics({ kcal: 60, bpm: 128, hrAtMs: h.clock.now });
    assert.deepEqual(h.tracker.current(), { kcal: 60, estimated: false, bpm: readHr ? 128 : null });
  }
});

test('phone metrics { failed: true } → back to the estimate, session treated as gone', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  h.clock.now = T0 + 1_800_000;
  h.tracker.notePhoneMetrics({ kcal: 60, bpm: 128, hrAtMs: h.clock.now });
  assert.equal(h.tracker.current().estimated, false);
  h.tracker.notePhoneMetrics({ kcal: 0, bpm: null, hrAtMs: null, failed: true });
  assert.deepEqual(h.tracker.current(), { kcal: 100, estimated: true, bpm: null });
  // Later metrics from the dead session are ignored.
  h.tracker.notePhoneMetrics({ kcal: 70, bpm: 128, hrAtMs: h.clock.now });
  assert.equal(h.tracker.current().estimated, true);
  await flush();
  assert.equal(h.calls.discard, 1, 'native state is cleared once');
  const end = h.tracker.end(h.clock.now);
  assert.equal(end.phoneTotals, null);
  assert.equal(h.calls.stop.length, 0);
});

test('watch source with cal 0 so far shows the estimate; cal > 0 is measured as is', async () => {
  const h = harness();
  h.tracker.begin(begin({ env: { ...env26, platform: 'android' } }));
  await flush();
  h.clock.now = T0 + 1_800_000;
  h.tracker.noteWatchMetrics({ bpm: 100, cal: 0 });
  assert.deepEqual(h.tracker.current(), { kcal: 100, estimated: true, bpm: 100 });
  h.tracker.noteWatchMetrics({ bpm: 101, cal: 37.8 });
  assert.deepEqual(h.tracker.current(), { kcal: 37, estimated: false, bpm: 101 });
});

test('another profile: estimate only, phone never started', async () => {
  const h = harness();
  h.tracker.begin(begin({ env: { ...env26, owner: false } }));
  await flush();
  h.clock.now = T0 + 1_800_000;
  assert.deepEqual(h.tracker.current(), { kcal: 100, estimated: true, bpm: null });
  assert.equal(h.calls.start.length, 0);
  assert.equal(h.timers.length, 0);
});

test('no bodyweight and no session: no number at all', async () => {
  const h = harness();
  h.tracker.begin(begin({ bodyweightKg: null, env: { ...env26, platform: 'android' } }));
  await flush();
  h.clock.now = T0 + 1_800_000;
  assert.deepEqual(h.tracker.current(), { kcal: null, estimated: false, bpm: null });
});

test('end(): stops a running session; the estimate top-up (estimate − builder) is handed to the save, not written at stop', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  const end = T0 + 1_800_000; // estimate 100
  h.clock.now = end;
  h.tracker.notePhoneMetrics({ kcal: 30, bpm: 128, hrAtMs: end }); // 30 < 50 % of 100
  const f = h.tracker.end(end);
  assert.deepEqual(f.reading, { kcal: 100, estimated: true });
  assert.equal(f.source, 'phoneSession');
  assert.deepEqual(h.calls.stop, [end]);
  assert.deepEqual(f.topUp, { kcal: 70, estimated: true });
  assert.deepEqual(await f.phoneTotals, { kcal: 31.5, avgHr: 120, maxHr: 150, lastHrAtMs: null });

  const m = harness();
  m.tracker.begin(begin());
  await flush();
  m.clock.now = end;
  m.tracker.notePhoneMetrics({ kcal: 60, bpm: 128, hrAtMs: end });
  const g = m.tracker.end(end);
  assert.deepEqual(g.reading, { kcal: 60, estimated: false });
  assert.deepEqual(m.calls.stop, [end]);
  assert.deepEqual(g.topUp, { kcal: 0, estimated: false });
});

test('a begin that lands after its workout already ended or was discarded does nothing', async () => {
  for (const close of ['end', 'discard'] as const) {
    const h = harness();
    h.tracker.claim('w1');
    assert.equal(h.tracker.workoutId(), 'w1', 'claimed while its settings are read');
    if (close === 'end') {
      const f = h.tracker.end(T0 + 1_000);
      assert.equal(f.phoneTotals, null);
      assert.deepEqual(f.reading, { kcal: null, estimated: false });
    } else h.tracker.discard();
    assert.equal(h.tracker.workoutId(), null);
    h.tracker.begin(begin());
    await flush();
    assert.equal(h.tracker.workoutId(), null);
    assert.equal(h.calls.start.length, 0, 'no session for a workout that is over');
  }
});

test('a claim is taken over by its begin', async () => {
  const h = harness();
  h.tracker.claim('w1');
  h.tracker.begin(begin());
  await flush();
  assert.equal(h.calls.start.length, 1);
  assert.equal(h.tracker.workoutId(), 'w1');
});

test('end() while the session is still starting: no totals, discarded once it starts', async () => {
  const h = harness({});
  h.tracker.begin(begin());
  await flush();
  const f = h.tracker.end(T0 + 60_000);
  assert.equal(f.phoneTotals, null);
  h.resolveStart('started');
  await flush();
  assert.equal(h.calls.discard, 1);
  assert.equal(h.calls.stop.length, 0);
});

test('end() and discard() clear the state; discard() discards a running session once', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  h.tracker.end(T0 + 60_000);
  assert.equal(h.tracker.workoutId(), null);
  assert.deepEqual(h.tracker.current(), { kcal: null, estimated: false, bpm: null });

  const d = harness();
  d.tracker.begin(begin());
  await flush();
  d.tracker.discard();
  d.tracker.discard();
  await flush();
  assert.equal(d.tracker.workoutId(), null);
  assert.equal(d.calls.discard, 1);
  assert.equal(d.calls.stop.length, 0);
  // Metrics after the end are ignored.
  d.tracker.noteWatchMetrics({ bpm: 1, cal: 1 });
  d.tracker.notePhoneMetrics({ kcal: 1, bpm: 1, hrAtMs: 1 });
  assert.equal(d.tracker.workoutId(), null);
});

test('a late Watch-launch result or timer after the end does nothing', async () => {
  const h = harness();
  const launch = deferred<'launched' | 'failed' | 'skipped'>();
  h.tracker.begin(begin({ env: { ...env26, watchAppInstalled: true }, watchLaunch: launch.promise }));
  h.tracker.discard();
  launch.resolve('failed');
  await flush();
  h.fire();
  await flush();
  assert.equal(h.calls.start.length, 0);
});

test('finalReading has no side effects', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  h.clock.now = T0 + 1_800_000;
  h.tracker.notePhoneMetrics({ kcal: 60, bpm: 128, hrAtMs: h.clock.now });
  const a = h.tracker.finalReading(h.clock.now);
  const b = h.tracker.finalReading(h.clock.now);
  assert.deepEqual(a, b);
  assert.deepEqual(a, { kcal: 60, estimated: false });
  assert.equal(h.calls.stop.length, 0);
  assert.equal(h.calls.discard, 0);
  assert.equal(h.tracker.workoutId(), 'w1');
});

// --- finishFor / discardFor / settled: every session ends saved or discarded ---

test('finishFor: hands a stopped session over, and sweeps nothing while it is in hand', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  const f = h.tracker.finishFor('w1', T0 + 60_000);
  assert.ok(f?.phoneTotals, 'the stopped session goes to the save');
  assert.deepEqual(h.calls.stop, [T0 + 60_000]);
  // The screen's leave() for the same workout, after the layout finished it.
  h.tracker.discardFor('w1');
  // A finish of a workout the tracker never held (relaunch) while that one
  // is still waiting for its save.
  assert.equal(h.tracker.finishFor('w2', T0 + 70_000), undefined);
  await flush();
  assert.equal(h.calls.discard, 0, 'a session in hand is never swept');
  h.tracker.settled(f!);
  h.tracker.discardFor('w3');
  await flush();
  assert.equal(h.calls.discard, 1, 'once settled, an orphan is swept again');
});

test('finishFor a workout the tracker does not hold (relaunch): no finish, any orphan session swept', async () => {
  const h = harness();
  assert.equal(h.tracker.finishFor('w1', T0), undefined);
  await flush();
  assert.equal(h.calls.discard, 1);
});

test('finishFor while only claimed (begin still reading settings): closed, orphan swept, late begin starts nothing', async () => {
  const h = harness();
  h.tracker.claim('w1');
  const f = h.tracker.finishFor('w1', T0 + 1_000);
  assert.equal(f?.phoneTotals ?? null, null);
  await flush();
  assert.equal(h.calls.discard, 1);
  h.tracker.begin(begin());
  await flush();
  assert.equal(h.calls.start.length, 0);
});

test('finishFor with no running session (estimate or Watch): sweeps so nothing native outlives the workout', async () => {
  const h = harness();
  h.tracker.begin(begin({ env: { ...env26, phoneSessionSupported: false } }));
  await flush();
  h.clock.now = T0 + 1_800_000;
  const f = h.tracker.finishFor('w1', h.clock.now);
  assert.deepEqual(f?.reading, { kcal: 100, estimated: true });
  assert.equal(f?.phoneTotals, null);
  await flush();
  assert.equal(h.calls.discard, 1);
  assert.equal(h.calls.stop.length, 0);
});

test('finishFor / discardFor leave another workout the tracker holds alone', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  assert.equal(h.tracker.finishFor('other', T0 + 1_000), undefined);
  h.tracker.discardFor('other');
  await flush();
  assert.equal(h.tracker.workoutId(), 'w1');
  assert.equal(h.calls.discard, 0);
  assert.equal(h.calls.stop.length, 0);
});

test('discardFor: a running session is discarded once; no session → orphan swept', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  h.tracker.discardFor('w1');
  await flush();
  assert.equal(h.calls.discard, 1);
  assert.equal(h.tracker.workoutId(), null);

  const n = harness();
  n.tracker.discardFor('w1');
  await flush();
  assert.equal(n.calls.discard, 1);
});

test('discardFor while the session is starting: discarded once the start resolves', async () => {
  const h = harness({});
  h.tracker.begin(begin());
  await flush();
  h.tracker.discardFor('w1');
  await flush();
  assert.equal(h.calls.discard, 0);
  h.resolveStart('started');
  await flush();
  assert.equal(h.calls.discard, 1);
});

test('back-to-back: the next workout starts its phone session only once the previous stopped one is settled', async () => {
  // Natively there is one session slot: starting the next workout's session
  // while the previous one waits for its save would throw that recording away.
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  const f = h.tracker.finishFor('w1', T0 + 60_000);
  assert.ok(f?.phoneTotals);
  h.tracker.begin(begin({ workoutId: 'w2', startedAtMs: T0 + 90_000 }));
  await flush();
  assert.deepEqual(h.calls.start, [T0], 'no start while w1 is in hand');
  assert.equal(h.tracker.current().estimated, true, 'the estimate meanwhile');
  h.tracker.settled(f!);
  await flush();
  assert.deepEqual(h.calls.start, [T0, T0 + 90_000], 'w2 starts once w1 is settled');
  assert.equal(h.calls.discard, 0);
});

test('back-to-back: a next workout that ended before the previous settled never starts a session', async () => {
  const h = harness();
  h.tracker.begin(begin());
  await flush();
  const f = h.tracker.finishFor('w1', T0 + 60_000);
  h.tracker.begin(begin({ workoutId: 'w2', startedAtMs: T0 + 90_000 }));
  await flush();
  const f2 = h.tracker.finishFor('w2', T0 + 120_000);
  assert.equal(f2?.phoneTotals ?? null, null);
  h.tracker.settled(f!);
  await flush();
  assert.deepEqual(h.calls.start, [T0]);
});
