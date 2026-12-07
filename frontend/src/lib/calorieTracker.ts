/**
 * Active calories for the workout in progress, from begin to finish.
 *
 * Module-level per-workout state (healthSync owns the one instance), so it
 * survives the workout screen unmounting and remounting. It decides the source
 * (lib/calorieSource.ts), runs the 30 s wait for the Watch, starts the iPhone's
 * own workout session (iOS 26+) once, and hands over to the Watch when its
 * metrics arrive: the phone session is then discarded, never saved, so only
 * one recorder ever writes a Health workout. The numbers come from
 * domain/calorieSelection.ts.
 *
 * Free of React Native and expo-modules-core: everything native comes in
 * through `deps`, so it is node-tested.
 */
import { estimateActiveKcal } from '../domain/calorieEstimate.ts';
import {
  HR_LIVE_MS,
  INITIAL_SELECTION,
  selectCalories,
  type CalorieReading,
  type SelectionState,
} from '../domain/calorieSelection.ts';
import {
  calorieSource,
  WATCH_CONFIRM_TIMEOUT_MS,
  type CalorieSource,
  type SourceEnv,
  type WatchLaunch,
} from './calorieSource.ts';

// Declared here and re-exported by modules/health, so this file stays native-free.
export type PhoneSessionStart = 'started' | 'recovered' | 'running' | 'failed' | 'unsupported';
export type PhoneSessionMetrics = { kcal: number; bpm: number | null; hrAtMs: number | null; failed?: boolean };
export type PhoneSessionTotals = { kcal: number; avgHr: number | null; maxHr: number | null; lastHrAtMs: number | null };

export type TrackerDeps = {
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  phone: {
    start(startedAtMs: number): Promise<PhoneSessionStart>;
    /** Ends the activity and collection only; nothing reaches Health until a save. */
    stop(endedAtMs: number): Promise<PhoneSessionTotals | null>;
    discard(): Promise<void>;
  };
};

export type TrackerBegin = {
  workoutId: string;
  startedAtMs: number;
  bodyweightKg: number | null;
  env: SourceEnv;
  readHr: boolean;
  watchLaunch: Promise<'launched' | 'failed' | 'skipped'>;
};

export type LiveCalories = { kcal: number | null; estimated: boolean; bpm: number | null };

export type CalorieFinish = {
  reading: CalorieReading;
  /** The stopped phone session's totals; null when no session was running. */
  phoneTotals: Promise<PhoneSessionTotals | null> | null;
  /** What the session's save adds when the reading is the estimate: the
   *  estimate minus what the builder measured, flagged. Added at save, never at
   *  stop, so a session that is discarded leaves no energy in Health. */
  topUp: { kcal: number; estimated: boolean };
  source: CalorieSource;
};

type PhoneState = 'idle' | 'starting' | 'running' | 'gone';

type State = {
  workoutId: string;
  startedAtMs: number;
  beginAt: number;
  bodyweightKg: number | null;
  env: SourceEnv;
  readHr: boolean;
  launch: WatchLaunch;
  watchMetricsSeen: boolean;
  watchKcal: number | null;
  watchBpm: number | null;
  phone: PhoneState;
  /** Discard the session as soon as its in-flight start resolves (never both stop and discard). */
  discardOnStart: boolean;
  builderKcal: number | null;
  lastHrAtMs: number | null;
  bpm: number | null;
  selection: SelectionState;
  timer: unknown;
};

const NOTHING: LiveCalories = { kcal: null, estimated: false, bpm: null };
const isStarted = (r: PhoneSessionStart) => r === 'started' || r === 'recovered' || r === 'running';

export function createCalorieTracker(deps: TrackerDeps) {
  let state: State | null = null;
  // A workout whose begin is still reading its settings (`claim`), and the
  // workouts already ended or discarded, so a begin that lands late starts
  // nothing for a workout that is over.
  let claimed: string | null = null;
  const closed = new Set<string>();
  // Stopped sessions handed to a finish (`finishFor`) and not yet saved or
  // discarded (`settled`). Natively there is one session slot: a sweep while
  // one waits for its save would throw that workout's recording away.
  const inHand = new Set<CalorieFinish>();

  const discardNative = () => {
    void deps.phone.discard().catch(() => {});
  };

  /** Ends any native session this tracker is not handing over: an orphan a
   *  relaunch left, or one a claim never reached. Never while a stopped
   *  session waits for its save. */
  const sweep = () => {
    if (inHand.size === 0) discardNative();
  };

  /** The workout this tracker holds (begun or claimed), else null. */
  const held = (): string | null => state?.workoutId ?? claimed;

  const clearTimer = (s: State) => {
    if (s.timer != null) {
      deps.clearTimer(s.timer);
      s.timer = null;
    }
  };

  const sourceOf = (s: State): CalorieSource =>
    calorieSource(true, s.env, {
      watchMetricsSeen: s.watchMetricsSeen,
      watchLaunch: s.launch,
      msSinceBegin: deps.now() - s.beginAt,
    });

  /** Hand the phone session over: discard it now, or once its start resolves. */
  const dropPhone = (s: State) => {
    if (s.phone === 'starting') s.discardOnStart = true;
    else if (s.phone === 'running') {
      s.phone = 'gone';
      discardNative();
    }
  };

  const startPhone = (s: State) => {
    s.phone = 'starting';
    deps.phone
      .start(s.startedAtMs)
      .catch((): PhoneSessionStart => 'failed')
      .then((r) => {
        if (!isStarted(r)) {
          s.phone = 'gone';
          s.discardOnStart = false;
          return;
        }
        if (s.discardOnStart || state !== s) {
          s.discardOnStart = false;
          s.phone = 'gone';
          discardNative();
          return;
        }
        s.phone = 'running';
      });
  };

  const evaluate = (s: State) => {
    if (state !== s) return;
    const src = sourceOf(s);
    if (src !== 'awaitWatch') clearTimer(s);
    // A previous workout's stopped session still waiting for its save holds
    // the one native slot (a start would drop it): wait for `settled`, on the
    // estimate meanwhile.
    if (src === 'phoneSession' && s.phone === 'idle' && inHand.size === 0) startPhone(s);
    if (src === 'watch') dropPhone(s);
  };

  const builderInput = (s: State) =>
    (s.phone === 'running' || s.phone === 'starting') && !s.discardOnStart ? s.builderKcal : null;

  const discard = (): void => {
    if (!state && claimed) {
      closed.add(claimed);
      claimed = null;
    }
    const s = state;
    if (!s) return;
    closed.add(s.workoutId);
    clearTimer(s);
    state = null;
    dropPhone(s);
  };

  const read = (s: State, nowMs: number): { reading: CalorieReading; selection: SelectionState } => {
    const activeMs = nowMs - s.startedAtMs;
    if (s.watchMetricsSeen) {
      if (s.watchKcal != null && s.watchKcal > 0) {
        return { reading: { kcal: Math.floor(s.watchKcal), estimated: false }, selection: s.selection };
      }
      const est = estimateActiveKcal(s.bodyweightKg, activeMs);
      return {
        reading: est != null ? { kcal: Math.floor(est), estimated: true } : { kcal: null, estimated: false },
        selection: s.selection,
      };
    }
    const r = selectCalories(s.selection, {
      nowMs,
      activeMs,
      bodyweightKg: s.bodyweightKg,
      builderKcal: builderInput(s),
      lastHrAtMs: s.phone === 'gone' ? null : s.lastHrAtMs,
    });
    return { reading: r.reading, selection: r.state };
  };

  const end = (endedAtMs: number): CalorieFinish => {
    const s = state;
    const none: CalorieFinish = {
      reading: { kcal: null, estimated: false },
      phoneTotals: null,
      topUp: { kcal: 0, estimated: false },
      source: 'none',
    };
    if (!s) {
      if (claimed) {
        closed.add(claimed);
        claimed = null;
      }
      return none;
    }
    closed.add(s.workoutId);
    const { reading } = read(s, endedAtMs);
    const source = sourceOf(s);
    clearTimer(s);
    state = null;
    let phoneTotals: Promise<PhoneSessionTotals | null> | null = null;
    const topUp = {
      kcal: reading.estimated && reading.kcal != null ? Math.max(0, reading.kcal - (s.builderKcal ?? 0)) : 0,
      estimated: reading.estimated,
    };
    if (s.phone === 'running') {
      s.phone = 'gone';
      phoneTotals = deps.phone.stop(endedAtMs).catch(() => null);
    } else if (s.phone === 'starting') {
      // Nothing measured yet: the plain save path writes; the session goes.
      s.discardOnStart = true;
    }
    return { reading, phoneTotals, topUp, source };
  };

  return {
    /** Marks `workoutId` as starting before its begin's settings are read. */
    claim(workoutId: string): void {
      if (state?.workoutId === workoutId || closed.has(workoutId)) return;
      claimed = workoutId;
    },

    begin(b: TrackerBegin): void {
      if (state?.workoutId === b.workoutId) return;
      if (closed.has(b.workoutId)) return;
      if (claimed === b.workoutId) claimed = null;
      if (state) discard();
      const s: State = {
        workoutId: b.workoutId,
        startedAtMs: b.startedAtMs,
        beginAt: deps.now(),
        bodyweightKg: b.bodyweightKg,
        env: b.env,
        readHr: b.readHr,
        launch: 'pending',
        watchMetricsSeen: false,
        watchKcal: null,
        watchBpm: null,
        phone: 'idle',
        discardOnStart: false,
        builderKcal: null,
        lastHrAtMs: null,
        bpm: null,
        selection: INITIAL_SELECTION,
        timer: null,
      };
      state = s;
      if (sourceOf(s) === 'awaitWatch') {
        s.timer = deps.setTimer(() => {
          s.timer = null;
          evaluate(s);
        }, WATCH_CONFIRM_TIMEOUT_MS);
      }
      b.watchLaunch
        .catch(() => 'failed' as const)
        .then((r) => {
          if (state !== s) return;
          s.launch = r;
          evaluate(s);
        });
      evaluate(s);
    },

    workoutId(): string | null {
      return state?.workoutId ?? claimed;
    },

    noteWatchMetrics(m: { bpm: number; cal: number }): void {
      const s = state;
      if (!s) return;
      s.watchMetricsSeen = true;
      s.watchKcal = Number.isFinite(m.cal) ? m.cal : null;
      s.watchBpm = Number.isFinite(m.bpm) ? m.bpm : null;
      evaluate(s);
    },

    notePhoneMetrics(m: PhoneSessionMetrics): void {
      const s = state;
      if (!s || s.discardOnStart || (s.phone !== 'starting' && s.phone !== 'running')) return;
      if (m.failed) {
        // The session died: back to the estimate. Discard it so the native side
        // holds no dead session (a later start would otherwise say "running").
        s.builderKcal = null;
        s.lastHrAtMs = null;
        s.bpm = null;
        s.selection = INITIAL_SELECTION;
        dropPhone(s);
        if (s.phone === 'starting') return; // discarded once its start resolves
        s.phone = 'gone';
        return;
      }
      if (Number.isFinite(m.kcal)) s.builderKcal = m.kcal;
      if (m.hrAtMs != null && Number.isFinite(m.hrAtMs)) s.lastHrAtMs = m.hrAtMs;
      if (m.bpm != null && Number.isFinite(m.bpm)) s.bpm = m.bpm;
    },

    current(): LiveCalories {
      const s = state;
      if (!s) return NOTHING;
      const now = deps.now();
      const { reading, selection } = read(s, now);
      s.selection = selection;
      let bpm: number | null = null;
      if (s.watchMetricsSeen) bpm = s.watchBpm;
      else if (s.readHr && s.phone !== 'gone' && s.lastHrAtMs != null && now - s.lastHrAtMs <= HR_LIVE_MS) bpm = s.bpm;
      return { kcal: reading.kcal, estimated: reading.estimated, bpm };
    },

    finalReading(endedAtMs: number): CalorieReading {
      const s = state;
      if (!s) return { kcal: null, estimated: false };
      return read(s, endedAtMs).reading;
    },

    end,

    discard,

    /**
     * The finish of `workoutId`. Its CalorieFinish when this tracker held it,
     * else undefined (a relaunch, or another workout). A returned finish with
     * a stopped session is in hand until `settled`: the caller must pass it to
     * syncFinishedWorkout (which saves or discards it) or discard it itself.
     * Any native session not handed over is swept.
     */
    finishFor(workoutId: string, endedAtMs: number): CalorieFinish | undefined {
      const h = held();
      if (h != null && h !== workoutId) return undefined;
      const f = h === workoutId ? end(endedAtMs) : undefined;
      if (f?.phoneTotals) inHand.add(f);
      else sweep();
      return f;
    },

    /** Discards `workoutId`, and sweeps any native session it did not own. */
    discardFor(workoutId: string): void {
      const h = held();
      if (h != null && h !== workoutId) return;
      const phone = state?.workoutId === workoutId ? state.phone : null;
      discard();
      // A running or starting session is discarded by discard() itself.
      if (phone !== 'running' && phone !== 'starting') sweep();
    },

    /** The finish's stopped session was saved or discarded. */
    settled(f: CalorieFinish): void {
      inHand.delete(f);
      if (state && inHand.size === 0) evaluate(state);
    },
  };
}
