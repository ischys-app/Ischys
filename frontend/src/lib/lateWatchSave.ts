/**
 * A Watch save that reaches the phone after the phone wrote its own entry for
 * the same workout (#167).
 *
 * A finish on the phone settles one Health writer: a Watch that answers says
 * it saves, and one that cannot answer in time is queued a discard while the
 * phone writes. The gap is an answer that is lost or late: the Watch got the
 * stop and saved, but the phone heard nothing in time and wrote as well. The
 * queued discard then finds no session to discard. Two entries, and the sweep
 * that finds such pairs needs workout READ access, which many users have not
 * granted.
 *
 * The Watch's `workoutSaved` settles it without any read. It carries its
 * recording's UUID and when the recording ran. When a workout whose entry the
 * phone wrote covers the same time, that entry is the duplicate, and an app
 * may always delete what it wrote itself: write access is enough.
 *
 * The saves are kept on the device (see healthSync.ts) until they are dealt
 * with, because the save, the phone's write and an unlocked Health store can
 * each come at a different time, across a relaunch.
 *
 * Pure, so `node --test` covers it.
 */
import type { HealthEntry } from '../domain/healthEntry.ts';

/** A Watch save, with when its recording ran and when the phone heard it. Epoch ms. */
export type LateSave = { uuid: string; startedAt: number; endedAt: number; heardAt: number };

/**
 * How long a save is kept for a phone entry to appear beside it, or for Health
 * to be unlocked to take that entry back. A finish writes within a minute; a
 * phone locked in a bag for a day is the long case.
 */
export const LATE_SAVE_KEEP_MS = 3 * 86_400_000;

/** Kept at most; the newest win. */
const LATE_SAVE_MAX = 20;

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * The save in a Watch message, or null when it is not one that can be matched:
 * not a save, or from a Watch build that does not say when its recording ran.
 */
export function watchSaveFrom(
  a: { action: string; uuid?: unknown; startedAt?: unknown; endedAt?: unknown },
  heardAt: number,
): LateSave | null {
  if (a.action !== 'workoutSaved') return null;
  if (typeof a.uuid !== 'string' || a.uuid.length === 0) return null;
  if (!isTime(a.startedAt) || !isTime(a.endedAt) || !(a.endedAt > a.startedAt)) return null;
  return { uuid: a.uuid, startedAt: a.startedAt, endedAt: a.endedAt, heardAt };
}

const fresh = (s: LateSave, now: number) => now - s.heardAt <= LATE_SAVE_KEEP_MS;

/** `saves` with `save` added once (the Watch may send it twice), old ones dropped. */
export function rememberLateSave(saves: readonly LateSave[], save: LateSave, now: number): LateSave[] {
  const kept = saves.filter((s) => fresh(s, now));
  if (!kept.some((s) => s.uuid === save.uuid)) kept.push(save);
  return kept.slice(-LATE_SAVE_MAX);
}

/** `saves` without the expired ones. */
export function freshLateSaves(saves: readonly LateSave[], now: number): LateSave[] {
  return saves.filter((s) => fresh(s, now));
}

/** What was stored; anything unreadable is nothing. */
export function parseLateSaves(raw: string | null): LateSave[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((s) => {
      const save = s && typeof s === 'object' ? watchSaveFrom({ action: 'workoutSaved', ...s }, s.heardAt) : null;
      return save && isTime(save.heardAt) ? [save] : [];
    });
  } catch {
    return [];
  }
}

/** A finished workout as stored: its window and the Health entry it records. */
export type LateSaveCandidate = {
  id: string;
  entry: HealthEntry | null;
  startedAt: number;
  endedAt: number;
};

export type LateSaveStep =
  /** The phone's own entry `uuid`, on workout `workoutId`, is the duplicate. */
  | { kind: 'remove'; workoutId: string; uuid: string }
  /** A workout already records the recording: nothing left to do. */
  | { kind: 'settled' }
  /** Nothing to do now: no phone entry is clearly this recording's duplicate. */
  | { kind: 'wait' };

/**
 * Covering most of each other, as Health's own lookup matches a workout and
 * its entry: the Watch's recording begins a moment after the workout and ends
 * with it, while back-to-back workouts only touch at an edge.
 */
function sameSession(a: { startedAt: number; endedAt: number }, b: { startedAt: number; endedAt: number }) {
  const overlap = Math.min(a.endedAt, b.endedAt) - Math.max(a.startedAt, b.startedAt);
  if (!(overlap > 0)) return false;
  return overlap >= (a.endedAt - a.startedAt) / 2 && overlap >= (b.endedAt - b.startedAt) / 2;
}

/**
 * What to do about `save` given the workouts that could be its. Only a
 * workout whose entry the PHONE wrote, with its UUID on record, at the same
 * time as the recording, and the only such workout, is ever touched: a Watch
 * recording, or an entry that might be another workout's, never is.
 */
export function lateSaveStep(save: LateSave, workouts: readonly LateSaveCandidate[]): LateSaveStep {
  if (workouts.some((w) => w.entry?.uuid === save.uuid)) return { kind: 'settled' };
  const copies = workouts.filter(
    (w) => w.entry?.writer === 'phone' && w.entry.uuid != null && sameSession(w, save),
  );
  if (copies.length !== 1) return { kind: 'wait' };
  const [copy] = copies;
  return { kind: 'remove', workoutId: copy.id, uuid: copy.entry!.uuid! };
}

/** What `removeOwnWorkout` reported. */
export type OwnRemovalStatus = 'removed' | 'missing' | 'notOurs' | 'failed' | 'unavailable';

/**
 * What to record on the workout once its phone entry has been taken back, and
 * whether the save is dealt with. `entry`: the new entry; 'keepAsWatch' for
 * the stored one marked as the Watch's (Health says the phone did not write
 * it); null to leave it. A save not done is tried again later.
 */
export function afterOwnRemoval(
  status: OwnRemovalStatus,
  watchUuid: string,
): { entry: HealthEntry | 'keepAsWatch' | null; done: boolean } {
  switch (status) {
    case 'removed':
    case 'missing':
      return { entry: { uuid: watchUuid, writer: 'watch' }, done: true };
    case 'notOurs':
      return { entry: 'keepAsWatch', done: true };
    default:
      return { entry: null, done: false };
  }
}
