/**
 * The record of the Watch confirming it saved a session to Apple Health, and
 * the wait a finish makes on it.
 *
 * The Watch sends `workoutSaved` once its HKWorkout is stored. A finish on the
 * phone waits for that before deciding whether to write the workout itself
 * (see `syncFinishedWorkout` in healthSync.ts), so which confirmation belongs
 * to which finish is what stands between one Health entry and two.
 *
 * Time decides it: a confirmation counts for a finish when it was recorded at
 * or after the instant that finish gives as its start. That instant is when
 * the finish began — except for a finish drained from the launch buffer, where
 * the confirmation can have arrived first (below).
 *
 * No imports and no native calls, so it runs under `npm test`.
 */

type SaveAction = { action: string; uuid?: unknown; sentAt?: unknown };

/**
 * How far the Watch's clock may be behind the phone's before a failure it
 * reports counts as older than the finish it reached.
 */
const CLOCK_SKEW_MS = 5_000;

export function createWatchSaveLog(now: () => number = Date.now) {
  // Epoch ms of the latest confirmation; 0 when there has been none.
  let savedAt = 0;
  // The UUID it carried: which Health entry is the Watch's. Null from a Watch
  // build that predates sending it.
  let savedUuid: string | null = null;
  // Epoch ms of the latest report that the Watch could NOT save (#167); 0 when
  // there has been none. A finish started on the phone waits a long time for
  // a Watch that said it is saving, and this ends that wait at once.
  let failedAt = 0;
  // When the Watch sent that failure, by its own clock; null when it did not say.
  let failureSentAt: number | null = null;
  // Installed by the finish that is waiting, so a report wakes it. `at` is when
  // the report counts from.
  let wake: ((saved: boolean, at: number) => void) | null = null;

  /** Records `a` if it is a save confirmation or a failed save; ignores the rest. */
  const note = (a: SaveAction, at: number = now()): void => {
    if (a.action === 'workoutSaveFailed') {
      // The Watch sends a failure live and, if that fails, queued as well, so
      // the same one can arrive twice, the second long after (#167).
      const sentAt = typeof a.sentAt === 'number' && Number.isFinite(a.sentAt) ? a.sentAt : null;
      if (sentAt != null && sentAt === failureSentAt) return;
      // A queued one can reach the phone during a later finish: it counts
      // from when it was sent, not from when it arrived.
      const stamp = sentAt == null ? at : Math.min(at, sentAt + CLOCK_SKEW_MS);
      if (stamp < failedAt) return;
      failedAt = stamp;
      failureSentAt = sentAt;
      // A save already on record from later still stands.
      if (failedAt > savedAt) wake?.(false, stamp);
      return;
    }
    if (a.action !== 'workoutSaved') return;
    // Never backwards: a buffered confirmation recorded after a live one has
    // landed is the older of the two.
    if (at < savedAt) return;
    const uuid = typeof a.uuid === 'string' && a.uuid.length > 0 ? a.uuid : null;
    // The same save heard again: the Watch queues a copy when the live send
    // fails, and it can arrive during a later finish, which it is not about.
    if (uuid != null && uuid === savedUuid) return;
    savedAt = at;
    savedUuid = uuid;
    wake?.(true, at);
  };

  return {
    note,

    /**
     * Drops what has been recorded, on a profile switch. A finish already
     * waiting keeps waiting: it is woken by the next confirmation, as before.
     */
    forget(): void {
      savedAt = 0;
      savedUuid = null;
      failedAt = 0;
      failureSentAt = null;
    },

    /**
     * Records the confirmations among actions that arrived before JS was
     * listening and were buffered natively, and returns the instant a finish
     * drained with them must wait from.
     *
     * A phone app launched by the Watch's finish can be handed the "saved"
     * before anything has subscribed. By the time the finish from that same
     * drain begins, the confirmation is already in the past, and judged by the
     * finish's own start it would be someone else's. So both are pinned to
     * `at`, the moment of the drain: the finish waits from there, and finds it.
     *
     * A confirmation drained with no finish beside it belongs to a workout
     * that is already over. It is recorded at `at` too, which is before any
     * finish that starts later, so it never counts for one.
     */
    noteDrained(actions: readonly SaveAction[], at: number = now()): number {
      for (const a of actions) note(a, at);
      return at;
    },

    /** The UUID the latest confirmation carried, if it carried one. */
    get uuid(): string | null {
      return savedUuid;
    },

    /**
     * Resolves true once the Watch confirms a save recorded at or after
     * `since`, or false if none lands within `waitMs` or the Watch reports
     * that it could not save. One already on record counts, which closes the
     * race where the report beats the waiter; of a save and a failure both on
     * record, the later one decides.
     */
    wait(since: number, waitMs: number): Promise<boolean> {
      if (savedAt > 0 && savedAt >= since && savedAt >= failedAt) return Promise.resolve(true);
      if (failedAt > 0 && failedAt >= since && failedAt > savedAt) return Promise.resolve(false);
      return new Promise((resolve) => {
        let settled = false;
        const done = (saved: boolean) => {
          if (settled) return;
          settled = true;
          if (wake === woken) wake = null;
          clearTimeout(timer);
          resolve(saved);
        };
        // A report from before this finish began is another workout's.
        const woken = (saved: boolean, at: number) => {
          if (at >= since) done(saved);
        };
        wake = woken;
        const timer = setTimeout(() => done(false), waitMs);
      });
    },
  };
}
