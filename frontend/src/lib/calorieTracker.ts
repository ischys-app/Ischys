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
    stop(endedAtMs: number, topUpKcal: number, estimated: boolean): Promise<PhoneSessionTotals | null>;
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

  const discardNative = () => {
    void deps.phone.discard().catch(() => {});
  };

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
    if (src === 'phoneSession' && s.phone === 'idle') startPhone(s);
    if (src === 'watch') dropPhone(s);
  };

  const builderInput = (s: State) =>
    (s.phone === 'running' || s.phone === 'starting') && !s.discardOnStart ? s.builderKcal : null;

  const discard = (): void => {
    const s = state;
    if (!s) return;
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

  return {
    begin(b: TrackerBegin): void {
      if (state?.workoutId === b.workoutId) return;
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
      return state?.workoutId ?? null;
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

    end(endedAtMs: number): CalorieFinish {
      const s = state;
      if (!s) return { reading: { kcal: null, estimated: false }, phoneTotals: null, source: 'none' };
      const { reading } = read(s, endedAtMs);
      const source = sourceOf(s);
      clearTimer(s);
      state = null;
      let phoneTotals: Promise<PhoneSessionTotals | null> | null = null;
      if (s.phone === 'running') {
        s.phone = 'gone';
        const topUp =
          reading.estimated && reading.kcal != null ? Math.max(0, reading.kcal - (s.builderKcal ?? 0)) : 0;
        phoneTotals = deps.phone.stop(endedAtMs, topUp, reading.estimated).catch(() => null);
      } else if (s.phone === 'starting') {
        // Nothing measured yet: the plain save path writes; the session goes.
        s.discardOnStart = true;
      }
      return { reading, phoneTotals, source };
    },

    discard,
  };
}
