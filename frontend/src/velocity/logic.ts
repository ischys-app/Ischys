/**
 * Velocity maths for a set: the numbers shown under a set row and on the
 * camera overlay, and when a quiet sensor ends the set.
 *
 * Pure, so `node --test` can run it. See logic.test.ts.
 */
import type { SensorRep } from './protocol.ts';

/** A rep as stored against a set. */
export type VelocityRep = SensorRep & {
  /** Epoch ms the phone received it. */
  at: number;
  /** Seconds into the set's video, when one was recording. */
  videoTime?: number;
  /** Thrown out by the user (e.g. getting into position registered as a rep). */
  excluded?: boolean;
};

export type SetVideo = { uri: string; recordedAt: number };

export type VelocitySummary = {
  /** Fastest mean velocity in the set, m/s. */
  best: number;
  first: number;
  last: number;
  /** Average range of motion, cm. */
  romCm: number;
  /** Drop from the fastest rep to the last, %; null with one rep. */
  lossPct: number | null;
  /** Mean of the reps' mean velocities, m/s. */
  average: number;
  /** RepOne's "peak-end": (last + slowest) / 2, m/s. Fatigue at the end of the set. */
  peakEnd: number;
  /** Highest peak velocity in the set, m/s. */
  peakVelocity: number;
  /** Where in the ROM peak velocity happens, % of ROM (average); null without data. */
  pkhPct: number | null;
};

/**
 * RepOne's rule for a usable rep: mean and peak velocity both above 0 and
 * under 10 m/s, and some range of motion. Anything else is a misread. A rep
 * the user threw out doesn't count either.
 */
export const isValidRep = (r: SensorRep & { excluded?: boolean }): boolean =>
  !r.excluded && r.meanVelocity > 0 && r.meanVelocity < 10 && r.peakVelocity > 0 && r.peakVelocity < 10 && r.romMm > 0;

/** Whether the sensor sent something unusable (as opposed to the user throwing it out). */
export const isMisread = (r: SensorRep): boolean => !isValidRep({ ...r, excluded: false });

/** The set's rep count: every rep the user kept. */
export const keptCount = (reps: readonly VelocityRep[] | undefined): number =>
  (reps ?? []).filter((r) => !r.excluded).length;

/** Throw out rep `index`, or bring it back. */
export function toggleExcluded(reps: readonly VelocityRep[], index: number): VelocityRep[] {
  return reps.map((r, i) => (i === index ? { ...r, excluded: !r.excluded } : r));
}

/** One row of the rep table under a set. */
export type RepRow = {
  n: number;
  mean: number;
  peak: number;
  romCm: number;
  /** Where in the ROM peak velocity happened, %; null without data. */
  pkhPct: number | null;
  /** Raw sensor duration field (believed to be ms). */
  duration: number;
  /** Slower than the set's fastest counted rep, %; null for the fastest or a rep that doesn't count. */
  lossPct: number | null;
  /** Seconds after the set's first rep. */
  atSec: number;
  excluded: boolean;
  misread: boolean;
};

export function repRows(reps: readonly VelocityRep[] | undefined): RepRow[] {
  const list = reps ?? [];
  const counted = list.filter(isValidRep);
  const best = counted.length ? Math.max(...counted.map((r) => r.meanVelocity)) : 0;
  const t0 = list[0]?.at ?? 0;
  return list.map((r, i) => {
    const ok = isValidRep(r);
    return {
      n: i + 1,
      mean: r.meanVelocity,
      peak: r.peakVelocity,
      romCm: Math.round(r.romMm / 10),
      pkhPct: r.peakHeight > 0 && r.peakHeight <= r.romMm ? Math.round((100 * r.peakHeight) / r.romMm) : null,
      duration: r.duration,
      lossPct: ok && best > 0 && r.meanVelocity < best ? Math.round(((best - r.meanVelocity) / best) * 100) : null,
      atSec: Math.round((r.at - t0) / 1000),
      excluded: !!r.excluded,
      misread: isMisread(r),
    };
  });
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function summarize(all: readonly VelocityRep[] | undefined): VelocitySummary | null {
  const reps = (all ?? []).filter(isValidRep);
  if (reps.length === 0) return null;
  const v = reps.map((r) => r.meanVelocity);
  const best = Math.max(...v);
  const last = v[v.length - 1];
  const romCm = Math.round(reps.reduce((a, r) => a + r.romMm, 0) / reps.length / 10);
  const lossPct = reps.length > 1 && best > 0 ? Math.round(((best - last) / best) * 100) : null;
  const pkh = reps.filter((r) => r.peakHeight > 0 && r.peakHeight <= r.romMm).map((r) => (100 * r.peakHeight) / r.romMm);
  return {
    best,
    first: v[0],
    last,
    romCm,
    lossPct,
    average: r2(v.reduce((a, x) => a + x, 0) / v.length),
    peakEnd: r2((last + Math.min(...v)) / 2),
    peakVelocity: Math.max(...reps.map((r) => r.peakVelocity)),
    pkhPct: pkh.length ? Math.round(pkh.reduce((a, x) => a + x, 0) / pkh.length) : null,
  };
}

/** "avg 0.55 · peak-end 0.50 · peak 1.21 · PKH 58%": the second line under a set. */
export function detailLine(s: VelocitySummary): string {
  const parts = [`avg ${s.average.toFixed(2)}`];
  if (s.first !== s.last) parts.push(`peak-end ${s.peakEnd.toFixed(2)}`);
  parts.push(`peak ${s.peakVelocity.toFixed(2)}`);
  if (s.pkhPct != null) parts.push(`PKH ${s.pkhPct}%`);
  return parts.join(' · ');
}

/** Velocity loss bands: under 10% fresh, under 20% working, beyond that grinding. */
export type LossBand = 'fresh' | 'working' | 'grinding';

export function lossBand(pct: number | null): LossBand {
  if (pct === null || pct < 10) return 'fresh';
  if (pct < 20) return 'working';
  return 'grinding';
}

/** Appends a rep unless the sensor resent it (it does after a reconnect). */
export function addRep(reps: readonly VelocityRep[] | undefined, rep: VelocityRep): VelocityRep[] {
  const list = reps ?? [];
  if (list.some((r) => r.deviceRepId === rep.deviceRepId)) return list.slice();  return [...list, rep];
}

/**
 * Whether a set the sensor is filling should close: it has reps, and none came
 * for `timeoutSec`. A timeout of 0 (off) never closes.
 */
export function shouldClose(reps: readonly VelocityRep[] | undefined, timeoutSec: number, now: number): boolean {
  if (!reps || reps.length === 0 || timeoutSec <= 0) return false;
  return now - reps[reps.length - 1].at >= timeoutSec * 1000;
}

/** Seconds until the set closes, or null when it will not (no reps, timeout off). */
export function secondsToClose(reps: readonly VelocityRep[] | undefined, timeoutSec: number, now: number): number | null {
  if (!reps || reps.length === 0 || timeoutSec <= 0) return null;
  return Math.max(0, Math.ceil(timeoutSec - (now - reps[reps.length - 1].at) / 1000));
}

/** "0.52 m/s · 54 cm · 31% loss" */
export function summaryLine(s: VelocitySummary): string {
  const parts = [`${s.best.toFixed(2)} m/s`, `${s.romCm} cm`];
  if (s.lossPct !== null) parts.push(`${s.lossPct}% loss`);
  return parts.join(' · ');
}

// --- velocity stop ---

/**
 * When to tell you to rack it: once speed has fallen a set % from the set's
 * fastest rep (velocity-loss autoregulation), or once a rep is slower than a
 * floor (RepOne's "velocity threshold").
 */
export type VelocityStop =
  | { mode: 'off'; endSet: boolean }
  | { mode: 'loss'; lossPct: number; endSet: boolean }
  | { mode: 'floor'; floor: number; endSet: boolean };

export const DEFAULT_VELOCITY_STOP: VelocityStop = { mode: 'off', endSet: false };
export const LOSS_OPTIONS = [10, 15, 20, 25, 30, 40] as const;
export const FLOOR_OPTIONS = [0.15, 0.2, 0.25, 0.3, 0.4, 0.5] as const;

/** Reads a stored setting back, falling back to off for anything unusable. */
export function parseVelocityStop(raw: string | null | undefined): VelocityStop {
  try {
    const v = JSON.parse(raw ?? '') as Partial<{ mode: string; lossPct: number; floor: number; endSet: boolean }>;
    const endSet = v.endSet === true;
    if (v.mode === 'loss' && typeof v.lossPct === 'number' && v.lossPct > 0 && v.lossPct < 100)
      return { mode: 'loss', lossPct: v.lossPct, endSet };
    if (v.mode === 'floor' && typeof v.floor === 'number' && v.floor > 0 && v.floor < 3)
      return { mode: 'floor', floor: v.floor, endSet };
    return { mode: 'off', endSet };
  } catch {
    return DEFAULT_VELOCITY_STOP;
  }
}

/** Why the set should stop, or null. Only valid reps count. */
export function velocityStopHit(all: readonly VelocityRep[] | undefined, cfg: VelocityStop): string | null {
  const reps = (all ?? []).filter(isValidRep);
  if (!reps.length || cfg.mode === 'off') return null;
  const last = reps[reps.length - 1].meanVelocity;
  if (cfg.mode === 'floor') {
    return last < cfg.floor ? `Rep ${reps.length} at ${last.toFixed(2)} m/s, under ${cfg.floor.toFixed(2)}` : null;
  }
  if (reps.length < 2) return null;
  const best = Math.max(...reps.map((r) => r.meanVelocity));
  const loss = best > 0 ? ((best - last) / best) * 100 : 0;
  return loss >= cfg.lossPct ? `${Math.round(loss)}% velocity loss (limit ${cfg.lossPct}%)` : null;
}

export const TIMEOUT_OPTIONS =[0, 15, 20, 30, 45, 60, 90, 120] as const;
export const DEFAULT_TIMEOUT_SEC = 30;
