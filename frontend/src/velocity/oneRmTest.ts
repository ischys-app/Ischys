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

export type TestResult = LvProfile & { quality: Fit; spreadKg: number; points: { loadKg: number; velocity: number }[] };

export function testResult(points: readonly TestPoint[], mvt: number): TestResult | null {
  const pts = points
    .map((p) => ({ loadKg: p.loadKg, velocity: fastestClean(p) }))
    .filter((p): p is { loadKg: number; velocity: number } => p.velocity != null && p.loadKg > 0);
  const fit = fitLoadVelocity(pts, mvt);
  if (!fit) return null;
  const loads = pts.map((p) => p.loadKg);
  return { ...fit, quality: fitQuality(fit.r2), spreadKg: Math.max(...loads) - Math.min(...loads), points: pts };
}

/** Why a fit is weak, when it is. */
export function fitAdvice(r: TestResult, confirmedKg: number | null): string[] {
  const tips: string[] = [];
  if (r.quality !== 'good')
    tips.push('R² under 0.95: usually inconsistent intent, a noisy rep, or loads too close together. Drop bad reps or add a set.');
  if (confirmedKg && r.spreadKg < confirmedKg * 0.3)
    tips.push('Loads are close together, so small errors get magnified at 1RM. Spread them wider (≈45% to 85%+).');
  if (r.points.length < 3) tips.push('Three or more sets make a far steadier line than two.');
  return tips;
}
