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

type SaveAction = { action: string; uuid?: unknown };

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
  // Installed by the finish that is waiting, so a report wakes it.
  let wake: ((saved: boolean) => void) | null = null;

  /** Records `a` if it is a save confirmation or a failed save; ignores the rest. */
  const note = (a: SaveAction, at: number = now()): void => {
    if (a.action === 'workoutSaveFailed') {
      if (at < failedAt) return;
      failedAt = at;
      // A save already on record from later still stands.
      if (failedAt > savedAt) wake?.(false);
      return;
    }
    if (a.action !== 'workoutSaved') return;
    // Never backwards: a buffered confirmation recorded after a live one has
    // landed is the older of the two.
    if (at < savedAt) return;
    savedAt = at;
    savedUuid = typeof a.uuid === 'string' && a.uuid.length > 0 ? a.uuid : null;
    wake?.(true);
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
        const woken = (saved: boolean) => done(saved);
        wake = woken;
        const timer = setTimeout(() => done(false), waitMs);
      });
    },
  };
}
