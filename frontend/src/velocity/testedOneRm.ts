/**
 * Tested 1RM per exercise: a dated history you can set by hand (a meet, a
 * max-out day), which moves up by itself when a workout logs a heavier set of
 * one or more reps. The current value is the newest entry, so setting a lower
 * number by hand (after a break, an injury) takes effect too.
 *
 * Separate from the estimated 1RM, which stays Ischys' own calculation from
 * normal training.
 *
 * Pure, so `node --test` can run it. See testedOneRm.test.ts.
 */

export type OneRmSource = 'manual' | 'lift';

export type OneRmEntry = {
  id: string;
  exerciseId: string;
  /** When it was lifted or set, epoch ms. */
  at: number;
  kg: number;
  source: OneRmSource;
  /** The workout set that did it (source 'lift'). */
  setId: string | null;
  /** Reps of that set, for "182.5 kg × 1". */
  reps: number | null;
};

export const newOneRmId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Newest first. */
export const sortEntries = (entries: readonly OneRmEntry[]): OneRmEntry[] =>
  [...entries].sort((a, b) => b.at - a.at || b.kg - a.kg);

/** The current tested 1RM: the newest entry. */
export const currentOneRm = (entries: readonly OneRmEntry[]): OneRmEntry | null => sortEntries(entries)[0] ?? null;

/** A set as the workout sees it. */
export type LiftedSet = {
  setId: string;
  exerciseId: string;
  kg: number | null;
  reps: number | null;
  done: boolean;
  warmup: boolean;
  at: number;
};

export type OneRmChange =
  | { kind: 'none' }
  | { kind: 'add'; entry: Omit<OneRmEntry, 'id'> }
  | { kind: 'update'; id: string; kg: number; reps: number }
  | { kind: 'remove'; id: string };

/**
 * What a set means for the tested 1RM. A done working set of one or more reps
 * heavier than the current 1RM (not counting this set's own entry) becomes a
 * new entry; if the set is later edited lighter, unticked or made a warm-up,
 * its entry goes again. Bodyweight sets (no weight) never count.
 */
export function changeForSet(entries: readonly OneRmEntry[], set: LiftedSet): OneRmChange {
  const mine = entries.find((e) => e.source === 'lift' && e.setId === set.setId) ?? null;
  const others = entries.filter((e) => e !== mine && e.exerciseId === set.exerciseId);
  const current = currentOneRm(others);
  const qualifies =
    set.done && !set.warmup && set.kg != null && set.kg > 0 && (set.reps ?? 0) >= 1 && (current == null || set.kg > current.kg + 1e-9);
  if (!qualifies) return mine ? { kind: 'remove', id: mine.id } : { kind: 'none' };
  const kg = Math.round(set.kg! * 1000) / 1000;
  const reps = set.reps ?? 1;
  if (mine) return mine.kg === kg && mine.reps === reps ? { kind: 'none' } : { kind: 'update', id: mine.id, kg, reps };
  return {
    kind: 'add',
    entry: { exerciseId: set.exerciseId, at: set.at, kg, source: 'lift', setId: set.setId, reps },
  };
}

/**
 * All the changes for one exercise in one workout: only its heaviest done
 * working set can be a new 1RM (ramping up 170 → 175 → 182.5 is one new 1RM,
 * not three); any other set of the workout that had an entry loses it.
 */
export function changesForExercise(entries: readonly OneRmEntry[], sets: readonly LiftedSet[]): OneRmChange[] {
  const eligible = sets.filter((s) => s.done && !s.warmup && s.kg != null && s.kg > 0 && (s.reps ?? 0) >= 1);
  const top = eligible.reduce<LiftedSet | null>((a, s) => (a == null || s.kg! > a.kg! ? s : a), null);
  const ids = new Set(sets.map((s) => s.setId));
  const out: OneRmChange[] = [];
  for (const e of entries) {
    if (e.source === 'lift' && e.setId && ids.has(e.setId) && e.setId !== top?.setId) out.push({ kind: 'remove', id: e.id });
  }
  if (top) {
    const rest = entries.filter((e) => !(e.source === 'lift' && e.setId && ids.has(e.setId) && e.setId !== top.setId));
    const c = changeForSet(rest, top);
    if (c.kind !== 'none') out.push(c);
  }
  return out;
}

/** "182.5 kg × 1 in a workout" / "set by hand" */
export function sourceLabel(e: OneRmEntry, fmt: (kg: number) => string): string {
  if (e.source === 'lift') return `${fmt(e.kg)} × ${e.reps ?? 1} in a workout`;
  return 'set by hand';
}

/** Parses "2026-11-14" as local noon (so time zones can't move the day); null if not a date. */
export function parseDay(text: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d.getTime() : null;
}

export function formatDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
