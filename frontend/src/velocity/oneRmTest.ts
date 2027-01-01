/**
 * VBT 1RM test: 3–5 submaximal sets at rising loads, each lifted with maximum
 * intent; the fastest clean rep's mean velocity per set gives a load-velocity
 * line, solved for the load at the lift's minimum velocity threshold.
 *
 * Pure, so `node --test` can run it. See oneRmTest.test.ts.
 */
import { fitLoadVelocity, type LvProfile } from './history.ts';

/** One test set: a load and the mean velocities of its reps. */
export type TestPoint = {
  loadKg: number;
  /** Mean velocity of each rep, m/s. */
  reps: number[];
  /** Indexes of reps thrown out (bounce, hitch, bar-path cheat). */
  excluded: number[];
};

export type LadderStep = { pct: number; loadKg: number; reps: string; optional?: boolean; note: string };

/**
 * The load ladder for a confirmed 1RM: ~45% → ~90%, rounded to `stepKg`
 * (the smallest jump the plates allow). Duplicates after rounding are dropped.
 */
export function suggestLadder(oneRmKg: number, stepKg = 2.5): LadderStep[] {
  const plan: Omit<LadderStep, 'loadKg'>[] = [
    { pct: 45, reps: '5–6', note: 'Fast baseline. Short rest.' },
    { pct: 60, reps: '3–5', note: 'Short rest while you load plates.' },
    { pct: 75, reps: '2–3', note: 'Full rest from here: 2–5 min.' },
    { pct: 85, reps: '1–2', note: 'Crisp reps only.' },
    { pct: 90, reps: '1', optional: true, note: 'Optional: only if today feels good and form stays sharp.' },
  ];
  const seen = new Set<number>();
  const out: LadderStep[] = [];
  for (const p of plan) {
    const loadKg = Math.round((oneRmKg * p.pct) / 100 / stepKg) * stepKg;
    if (loadKg <= 0 || seen.has(loadKg)) continue;
    seen.add(loadKg);
    out.push({ ...p, loadKg: Math.round(loadKg * 1000) / 1000 });
  }
  return out;
}

/** The fastest rep that wasn't thrown out, or null. */
export function fastestClean(p: TestPoint): number | null {
  const ok = p.reps.filter((_, i) => !p.excluded.includes(i));
  return ok.length ? Math.max(...ok) : null;
}

export type Fit = 'good' | 'fair' | 'poor';

/** R² ≥ 0.95 good, ≥ 0.90 fair, else poor. */
export const fitQuality = (r2: number): Fit => (r2 >= 0.95 ? 'good' : r2 >= 0.9 ? 'fair' : 'poor');

export type TestResult = LvProfile & {
  quality: Fit;
  spreadKg: number;
  /** Heaviest tested load as % of the estimated 1RM: how far the line is stretched. */
  reachPct: number;
  /** Fastest minus slowest set speed, m/s: how much the load actually slowed the bar. */
  speedDropMs: number;
  /** The estimate leans on a long extrapolation or a flat line: treat it as a guess. */
  rough: boolean;
  points: { loadKg: number; velocity: number }[];
};

/** Below this the line is extended too far past the heaviest set to trust. */
export const MIN_REACH_PCT = 75;
/** Less speed change than this between the lightest and heaviest set is too flat to fit. */
export const MIN_SPEED_DROP = 0.15;

export function testResult(points: readonly TestPoint[], mvt: number): TestResult | null {
  const pts = points
    .map((p) => ({ loadKg: p.loadKg, velocity: fastestClean(p) }))
    .filter((p): p is { loadKg: number; velocity: number } => p.velocity != null && p.loadKg > 0);
  const fit = fitLoadVelocity(pts, mvt);
  if (!fit) return null;
  const loads = pts.map((p) => p.loadKg);
  const speeds = pts.map((p) => p.velocity);
  const reachPct = Math.round((100 * Math.max(...loads)) / fit.oneRm);
  const speedDropMs = Math.round((Math.max(...speeds) - Math.min(...speeds)) * 100) / 100;
  const quality = fitQuality(fit.r2);
  return {
    ...fit,
    quality,
    spreadKg: Math.max(...loads) - Math.min(...loads),
    reachPct,
    speedDropMs,
    rough: quality === 'poor' || reachPct < MIN_REACH_PCT || speedDropMs < MIN_SPEED_DROP,
    points: pts,
  };
}

/** Why a fit is weak, when it is, most important first. */
export function fitAdvice(r: TestResult, confirmedKg: number | null, fmt: (kg: number) => string = (kg) => `${kg} kg`): string[] {
  const tips: string[] = [];
  const heaviest = Math.max(...r.points.map((p) => p.loadKg));
  if (r.reachPct < MIN_REACH_PCT)
    tips.push(
      `Your heaviest set (${fmt(heaviest)}) is only ${r.reachPct}% of this estimate, so the line is stretched a long way past your data. ` +
        `Add heavier sets until one is near ${fmt(Math.round(r.oneRm * 0.8))} or the bar slows clearly; the estimate will come down fast if it's too high.`,
    );
  if (r.speedDropMs < MIN_SPEED_DROP)
    tips.push(
      `Speed barely changed between your lightest and heaviest set (${r.speedDropMs.toFixed(2)} m/s), so the slope is too flat to trust. ` +
        'Light loads are often capped by how fast the movement can go, not by strength: go heavier.',
    );
  if (r.quality !== 'good')
    tips.push('R² under 0.95: usually inconsistent intent, a noisy rep, or loads too close together. Drop bad reps or add a set.');
  if (confirmedKg && r.spreadKg < confirmedKg * 0.3)
    tips.push('Loads are close together, so small errors get magnified at 1RM. Spread them wider (≈45% to 85%+).');
  if (confirmedKg && Math.abs(r.oneRm - confirmedKg) > confirmedKg * 0.3)
    tips.push(`More than 30% away from the 1RM you confirmed (${fmt(confirmedKg)}). Check the loads and the MVT before trusting it.`);
  if (r.points.length < 3) tips.push('Three or more sets make a far steadier line than two.');
  return tips;
}

/**
 * Whether an exercise's equipment suits a velocity 1RM. The method is built on
 * barbell compound lifts; cable stacks (pulley ratios, friction), machines and
 * single-joint lifts slow down differently near max, and have no known MVT.
 */
export function equipmentCaveat(equipment: string | null | undefined): string | null {
  const e = (equipment ?? '').toLowerCase();
  if (!e || e === 'barbell' || e === 'trap bar' || e === 'trap_bar') return null;
  if (e.includes('cable'))
    return 'Cable lift: the stack weight isn’t the load you move (pulleys, friction) and there’s no known MVT for it, so treat the result as a rough guide and test up to heavy sets.';
  if (e.includes('machine') || e.includes('smith'))
    return 'Machine lift: the velocity method is built on free-weight barbell lifts, and machines have no known MVT, so treat the result as a rough guide.';
  return 'The velocity 1RM method is built on barbell compound lifts; for this equipment treat the result as a rough guide and test up to heavy sets.';
}
