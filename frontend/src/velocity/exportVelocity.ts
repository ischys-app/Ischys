/**
 * A set's velocity-sensor data as the CSV and JSON exports write it.
 * Pure, so it is tested without the database.
 *
 * CSV: summary columns appended after the stock ones, blank for sets without
 * sensor reps. The importer matches columns by name, so it reads past them.
 * JSON: a `velocity` object on each set that has reps, with every rep as the
 * sensor sent it (thrown-out and misread reps included, marked).
 */
import { isMisread, isValidRep, summarize, type VelocityRep } from './logic.ts';

export const VELOCITY_CSV_COLUMNS = [
  'velocity_reps',
  'mean_velocity_avg_ms',
  'mean_velocity_best_ms',
  'mean_velocity_first_ms',
  'mean_velocity_last_ms',
  'velocity_loss_pct',
  'peak_end_ms',
  'peak_velocity_max_ms',
  'rom_avg_cm',
  'pkh_avg_pct',
  'rep_mean_velocities_ms',
  'rep_peak_velocities_ms',
] as const;

const f2 = (x: number) => x.toFixed(2);

/** The velocity cells of one set's CSV row, in VELOCITY_CSV_COLUMNS order. */
export function velocityCsvCells(reps: readonly VelocityRep[] | undefined): string[] {
  const s = summarize(reps);
  if (!s || !reps) return VELOCITY_CSV_COLUMNS.map(() => '');
  const kept = reps.filter(isValidRep);
  return [
    String(kept.length),
    f2(s.average),
    f2(s.best),
    f2(s.first),
    f2(s.last),
    s.lossPct == null ? '' : String(s.lossPct),
    f2(s.peakEnd),
    f2(s.peakVelocity),
    String(s.romCm),
    s.pkhPct == null ? '' : String(s.pkhPct),
    // In rep order; ';' so the cell needs no quoting.
    kept.map((r) => f2(r.meanVelocity)).join(';'),
    kept.map((r) => f2(r.peakVelocity)).join(';'),
  ];
}

export type JsonVelocity = {
  summary: {
    reps: number;
    mean_velocity_avg: number;
    mean_velocity_best: number;
    mean_velocity_first: number;
    mean_velocity_last: number;
    velocity_loss_pct: number | null;
    peak_end: number;
    peak_velocity_max: number;
    rom_avg_cm: number;
    pkh_avg_pct: number | null;
  } | null;
  reps: {
    n: number;
    mean_velocity: number;
    peak_velocity: number;
    rom_mm: number;
    peak_height_mm: number;
    duration: number;
    at: string;
    video_time_s: number | null;
    excluded: boolean;
    misread: boolean;
  }[];
};

/** A set's `velocity` object for the JSON export, or undefined when it has no sensor reps. */
export function velocityJson(reps: readonly VelocityRep[] | undefined): JsonVelocity | undefined {
  if (!reps || reps.length === 0) return undefined;
  const s = summarize(reps);
  return {
    summary: s && {
      reps: reps.filter(isValidRep).length,
      mean_velocity_avg: s.average,
      mean_velocity_best: s.best,
      mean_velocity_first: s.first,
      mean_velocity_last: s.last,
      velocity_loss_pct: s.lossPct,
      peak_end: s.peakEnd,
      peak_velocity_max: s.peakVelocity,
      rom_avg_cm: s.romCm,
      pkh_avg_pct: s.pkhPct,
    },
    reps: reps.map((r, i) => ({
      n: i + 1,
      mean_velocity: r.meanVelocity,
      peak_velocity: r.peakVelocity,
      rom_mm: r.romMm,
      peak_height_mm: r.peakHeight,
      duration: r.duration,
      at: new Date(r.at).toISOString(),
      video_time_s: r.videoTime ?? null,
      excluded: !!r.excluded,
      misread: isMisread(r),
    })),
  };
}

/** Parse a velo_sets.reps cell; a damaged one reads as no reps. */
export function parseStoredReps(text: string): VelocityRep[] {
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? (v as VelocityRep[]) : [];
  } catch {
    return [];
  }
}
