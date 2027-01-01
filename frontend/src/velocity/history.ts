/**
 * Velocity history for an exercise: same-weight comparisons between sessions,
 * a load-velocity profile (velocity-based 1RM), and the readiness note shown
 * during a workout ("faster than usual: push" / "slower: take it easy").
 *
 * Pure, so `node --test` can run it. See history.test.ts.
 */
import { estimated1rm, EST_1RM_MAX_REPS } from '../domain/stats.ts';
import { isValidRep, type VelocityRep } from './logic.ts';

/** One logged set that has sensor reps. Weights in kg, times in epoch ms. */
export type VbtSet = {
  setId: string;
  workoutId: string;
  /** When the workout started. */
  at: number;
  weightKg: number;
  /** Reps as logged on the set (may differ from the sensor count). */
  reps: number;
  /**
   * 'normal', 'warmup', 'drop', 'failure'… Warm-ups count for velocity (the same
   * warm-up load each week is the best readiness check); only the rep-based
   * e1RM ignores them.
   */
  type: string;
  velReps: VelocityRep[];
};

const DAY = 86_400_000;

/** Loads within this many kg count as "the same weight". */
export const SAME_WEIGHT_TOLERANCE_KG = 1;

export const sameWeight = (a: number, b: number) => Math.abs(a - b) <= SAME_WEIGHT_TOLERANCE_KG;

/** Weight groups are keyed to the nearest 0.5 kg. */
export const weightKey = (kg: number) => Math.round(kg * 2) / 2;

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Fastest usable rep (RepOne's validity rule: 0 < velocity < 10 m/s, some ROM). */
export const bestRep = (s: VbtSet) => Math.max(...s.velReps.filter(isValidRep).map((r) => r.meanVelocity));

/** Any loaded set with sensor reps, warm-ups included. */
export const hasVelocity = (s: VbtSet) => s.velReps.some(isValidRep) && s.weightKg > 0;
export const isWarmup = (s: VbtSet) => s.type === 'warmup';
export const isWorkingSet = (s: VbtSet) => !isWarmup(s) && hasVelocity(s);

/** One session's work at one weight. */
export type WeightSession = {
  workoutId: string;
  at: number;
  weightKg: number;
  sets: number;
  /** Logged reps per set, in order. */
  repsPerSet: number[];
  /** Fastest rep (mean velocity), m/s. */
  fastest: number;
  /** Average of every rep's mean velocity, m/s. */
  average: number;
  /** Best rep-based e1RM among these sets (Epley, sets of ≤10 reps), kg. */
  e1rm: number | null;
  /** Every set at this weight that session was a warm-up. */
  warmup: boolean;
};

export type WeightSessionRow = WeightSession & {
  /** Change from the previous session at this weight; null for the first. */
  delta: { fastestPct: number; averagePct: number; e1rmKg: number | null } | null;
};

/** Sessions at one weight, oldest first, with the change from the previous one. */
export function sessionsAtWeight(sets: readonly VbtSet[], weightKg: number): WeightSessionRow[] {
  const byWorkout = new Map<string, VbtSet[]>();
  for (const s of sets) {
    if (!hasVelocity(s) || !sameWeight(s.weightKg, weightKg)) continue;
    const list = byWorkout.get(s.workoutId) ?? [];
    list.push(s);
    byWorkout.set(s.workoutId, list);
  }
  const sessions: WeightSession[] = [...byWorkout.values()].map((list) => {
    const all = list.flatMap((s) => s.velReps.map((r) => r.meanVelocity));
    const e1rms = list
      .filter((s) => !isWarmup(s) && s.reps > 0 && s.reps <= EST_1RM_MAX_REPS)
      .map((s) => estimated1rm(s.weightKg, s.reps))
      .filter((x): x is number => x != null);
    return {
      workoutId: list[0].workoutId,
      at: list[0].at,
      weightKg: weightKey(weightKg),
      sets: list.length,
      repsPerSet: list.map((s) => s.reps),
      fastest: round3(Math.max(...all)),
      average: round3(mean(all)),
      e1rm: e1rms.length ? Math.max(...e1rms) : null,
      warmup: list.every(isWarmup),
    };
  });
  sessions.sort((a, b) => a.at - b.at);
  return sessions.map((s, i) => {
    const prev = sessions[i - 1];
    if (!prev) return { ...s, delta: null };
    return {
      ...s,
      delta: {
        fastestPct: pct(s.fastest, prev.fastest),
        averagePct: pct(s.average, prev.average),
        e1rmKg: s.e1rm != null && prev.e1rm != null ? Math.round((s.e1rm - prev.e1rm) * 10) / 10 : null,
      },
    };
  });
}

const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : 0);

/** Weights with sensor sets, most-trained first (ties: heavier first). */
export function weightsTrained(sets: readonly VbtSet[]): { weightKg: number; sessions: number }[] {
  const m = new Map<number, Set<string>>();
  for (const s of sets) {
    if (!hasVelocity(s)) continue;
    const k = weightKey(s.weightKg);
    const ws = m.get(k) ?? new Set<string>();
    ws.add(s.workoutId);
    m.set(k, ws);
  }
  return [...m.entries()]
    .map(([weightKg, ws]) => ({ weightKg, sessions: ws.size }))
    .sort((a, b) => b.sessions - a.sessions || b.weightKg - a.weightKg);
}

// --- load-velocity profile ---

/**
 * The last session before this workout with sensor reps at (about) this
 * weight: its sets of the same kind (warm-up or working), oldest first. For the
 * "last time" note you read before lifting.
 */
export function lastAtWeight(
  sets: readonly VbtSet[],
  today: { workoutId: string; weightKg: number; warmup?: boolean },
): { workoutId: string; at: number; sets: VbtSet[] } | null {
  const match = sets.filter(
    (s) =>
      s.workoutId !== today.workoutId &&
      hasVelocity(s) &&
      sameWeight(s.weightKg, today.weightKg) &&
      isWarmup(s) === !!today.warmup,
  );
  if (!match.length) return null;
  const latest = match.reduce((a, b) => (b.at > a.at ? b : a));
  return {
    workoutId: latest.workoutId,
    at: latest.at,
    sets: match.filter((s) => s.workoutId === latest.workoutId),
  };
}

export type LvProfile = {
  /** velocity = intercept + slope × load (slope is negative). */
  intercept: number;
  slope: number;
  /** Load at the minimum velocity threshold, kg. */
  oneRm: number;
  /** Distinct loads the fit used. */
  loads: number;
  r2: number;
};

/**
 * Minimum velocity thresholds: the mean velocity of a true 1RM. Rough
 * population values; the user picks per exercise.
 */
export const MVT_OPTIONS = [0.15, 0.2, 0.25, 0.3, 0.35] as const;
export const DEFAULT_MVT = 0.3;

/**
 * Least-squares line through (load, fastest rep) of each sensor set, warm-ups
 * included: light warm-ups are the fast end of the profile. Needs at least two
 * loads 10 kg apart and a falling line; otherwise null.
 */
export function lvProfile(sets: readonly VbtSet[], mvt: number): LvProfile | null {
  return fitLoadVelocity(
    sets.filter(hasVelocity).map((s) => ({ loadKg: s.weightKg, velocity: bestRep(s) })),
    mvt,
  );
}

/** The line itself, from (load, velocity) points: also used by the 1RM test. */
export function fitLoadVelocity(points: readonly { loadKg: number; velocity: number }[], mvt: number): LvProfile | null {
  const pts = points.filter((p) => p.loadKg > 0 && p.velocity > 0).map((p) => ({ x: p.loadKg, y: p.velocity }));
  const loads = new Set(pts.map((p) => weightKey(p.x)));
  if (pts.length < 2 || loads.size < 2) return null;
  const xs = pts.map((p) => p.x);
  if (Math.max(...xs) - Math.min(...xs) < 10) return null;
  const mx = mean(xs);
  const my = mean(pts.map((p) => p.y));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const p of pts) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
  }
  const slope = sxy / sxx;
  if (!(slope < 0)) return null;
  const intercept = my - slope * mx;
  const oneRm = (mvt - intercept) / slope;
  if (!(oneRm > Math.max(...xs) * 0.9)) return null; // nonsense fits
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;
  return { intercept, slope, oneRm: Math.round(oneRm * 10) / 10, loads: loads.size, r2: Math.round(r2 * 100) / 100 };
}

/** Velocity-based e1RM per session: profile over the 28 days up to and including it. */
export function velocityOneRmTrend(
  sets: readonly VbtSet[],
  mvt: number,
  windowDays = 28,
): { at: number; workoutId: string; oneRm: number }[] {
  const sessions = [...new Map(sets.filter(hasVelocity).map((s) => [s.workoutId, s.at])).entries()].sort(
    (a, b) => a[1] - b[1],
  );
  const out: { at: number; workoutId: string; oneRm: number }[] = [];
  for (const [workoutId, at] of sessions) {
    const window = sets.filter((s) => s.at <= at && s.at > at - windowDays * DAY);
    const p = lvProfile(window, mvt);
    if (p) out.push({ at, workoutId, oneRm: p.oneRm });
  }
  return out;
}

// --- readiness ---

export type Readiness = {
  /** Today's fastest rep at this weight vs the baseline, %. */
  pct: number;
  baseline: number;
  today: number;
  /** Where the baseline came from. */
  basis: 'same-weight' | 'profile';
  level: 'push' | 'par' | 'easy' | 'back-off';
  message: string;
};

/**
 * Compares a set from today (a warm-up is ideal: same load every week, no
 * fatigue yet) with the last `days` of history (other workouts only): the
 * average fastest rep at the same weight when there are 2+ such sets, warm-ups
 * included, otherwise the load-velocity profile's prediction. Null without
 * enough history.
 */
export function readiness(
  history: readonly VbtSet[],
  today: { workoutId: string; weightKg: number; fastest: number; at: number; warmup?: boolean },
  mvt: number,
  days = 42,
  fmtWeight: (kg: number) => string = (kg) => `${kg} kg`,
): Readiness | null {
  const past = history.filter(
    (s) => hasVelocity(s) && s.workoutId !== today.workoutId && s.at < today.at && s.at > today.at - days * DAY,
  );
  const same = past.filter((s) => sameWeight(s.weightKg, today.weightKg));
  let baseline: number | null = null;
  let basis: Readiness['basis'] = 'same-weight';
  if (same.length >= 2) baseline = mean(same.map(bestRep));
  else {
    const p = lvProfile(past, mvt);
    if (p) {
      baseline = p.intercept + p.slope * today.weightKg;
      basis = 'profile';
    }
  }
  if (baseline == null || !(baseline > 0)) return null;
  const d = ((today.fastest - baseline) / baseline) * 100;
  const rounded = Math.round(d);
  const where = basis === 'same-weight' ? `your ${Math.round(days / 7)}-week average at ${fmtWeight(today.weightKg)}` : 'what your recent sets predict';
  let level: Readiness['level'];
  let message: string;
  const pre = today.warmup ? 'Warm-up ' : '';
  if (d >= 5) {
    level = 'push';
    message = `${pre}${rounded}% faster than ${where}. Good day: push it, add load or an extra set.`;
  } else if (d <= -10) {
    level = 'back-off';
    message = `${pre}${Math.abs(rounded)}% slower than ${where}. Back off today: drop 5–10% or cut a set.`;
  } else if (d <= -5) {
    level = 'easy';
    message = `${pre}${Math.abs(rounded)}% slower than ${where}. Take it easy: keep the load, stop well short of failure.`;
  } else {
    level = 'par';
    message = `${pre ? 'Warm-up on' : 'On'} par with ${where} (${rounded >= 0 ? '+' : ''}${rounded}%). Train as planned.`;
  }
  return { pct: rounded, baseline: round3(baseline), today: today.fastest, basis, level, message };
}
