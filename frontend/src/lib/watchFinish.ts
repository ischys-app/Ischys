/**
 * Decides who completes a Watch-initiated finish, and what the Watch is told
 * about how it went (the handshake, at the end of this file).
 *
 * The Watch's Finish/Discard buttons ask the phone to finish or discard the
 * workout (`WorkoutModel.requestFinish`, `PhoneLink.discardWorkout`). On the
 * phone that arrives as an `onWatchAction` event — and those are plain Expo events with no
 * buffering: whatever is listening at that instant handles it, and nothing else
 * ever will.
 *
 * The bug that motivated this module: `end` was handled ONLY inside the workout
 * screen. Finish on the wrist while that screen is not mounted — the user backed
 * out to Home, or iOS terminated the backgrounded app and `sendMessage` relaunched
 * it at the root route — and the event landed with no handler. The Watch showed
 * the workout finished, the phone left it `status: 'active'`, and Home offered to
 * resume a workout that was already over.
 *
 * So the root layout listens too, and this module decides which of the two acts:
 * the screen when it is mounted (it owns the full finish — Live Activity, Health
 * mirror, navigation to the summary), the root's fallback when it is not.
 * Routing rather than both-run, because a double finish would race the DB write
 * and double-fire the Health mirror.
 */

import { onProfileSwitch } from './activeProfile.ts';

/**
 * The workout id the mounted workout screen is handling, or null when no screen
 * is mounted. Module state rather than React state on purpose: the root layout's
 * listener is registered once, outside any component that could observe a hook.
 */
let claimedWorkoutId: string | null = null;

/** Where a Watch action should be handled. */
export type WatchFinishRoute = 'screen' | 'fallback' | 'ignore';

/** Actions that complete a workout. Everything else only makes sense to a
 *  mounted workout screen, so the fallback must never act on it. */
const COMPLETING_ACTIONS = new Set(['end', 'discard']);

/** Whether a Watch action ends the workout (Finish or Discard) rather than acting within it. */
export function completesWorkout(action: string): boolean {
  return COMPLETING_ACTIONS.has(action);
}

/**
 * Called by the workout screen while it is mounted. The returned release is
 * unmount-safe: it only clears the claim if this claim is still the current one,
 * so a slow unmount can't wipe out the claim a newly mounted screen just made.
 */
export function claimWatchFinish(workoutId: string): () => void {
  claimedWorkoutId = workoutId;
  return () => {
    if (claimedWorkoutId === workoutId) claimedWorkoutId = null;
  };
}

/**
 * Whether a workout screen is mounted and holding the Watch's Finish.
 *
 * For the fallback when it cannot tell which workout is active (reading it
 * failed), and so cannot route: a mounted screen answers the Watch itself, and
 * a "failed" sent over its head would show "Couldn't finish" on the wrist for
 * a finish that is about to work.
 */
export function screenHoldsWatchFinish(): boolean {
  return claimedWorkoutId !== null;
}

/** Drops every claim. Test seam — production code releases via `claimWatchFinish`. */
export function releaseAllWatchFinishClaims(): void {
  claimedWorkoutId = null;
  completedByFallback.clear();
}

// Claims and completions name the previous profile's workouts (#117).
onProfileSwitch(releaseAllWatchFinishClaims);

/** How the fallback completed a workout: stored, or thrown away. */
export type WatchCompletion = 'finished' | 'discarded';

type FinishedListener = (workoutId: string, completion: WatchCompletion) => void;
const finishedListeners = new Set<FinishedListener>();
// What the fallback has completed since the app started, for a screen that
// mounts a moment too late to be told.
const completedByFallback = new Map<string, WatchCompletion>();

/**
 * Fires when the fallback completed a workout, so screens showing it as running
 * can correct themselves.
 *
 * Home needs this: it refetches the active workout on navigation *focus*, and a
 * Watch finish moves nothing. Without a nudge its "workout in progress" bar sits
 * there offering to resume a workout that has already been written to history —
 * whether the app was in the foreground the whole time or backgrounded in a
 * pocket, since returning from background is not a focus change either.
 */
export function onWatchFinished(listener: FinishedListener): () => void {
  finishedListeners.add(listener);
  return () => {
    finishedListeners.delete(listener);
  };
}

/** Announces a fallback finish. Every listener runs even if an earlier one throws. */
export function notifyWatchFinished(
  workoutId: string,
  completion: WatchCompletion = 'finished',
): void {
  completedByFallback.set(workoutId, completion);
  for (const listener of finishedListeners) {
    try {
      listener(workoutId, completion);
    } catch {
      // A subscriber mid-unmount must not swallow the notification for the rest.
    }
  }
}

/**
 * How the fallback completed `workoutId` since the app started, or null if it
 * has not. A workout screen asks as it mounts: at launch the app reopens into
 * the workout it was closed in while a Finish from the wrist, waiting since
 * before, is applied — and which of the two happens first is not fixed.
 */
export function completedByWatch(workoutId: string): WatchCompletion | null {
  return completedByFallback.get(workoutId) ?? null;
}

/**
 * Who should handle `action`, given the workout the phone currently has active.
 * `activeWorkoutId` is what the DB says is running, not what any screen believes.
 *
 * `drained`: the action was waiting from before the app opened and was handed
 * to the root layout alone. A mounted screen wins a live action because it
 * hears it too; it never hears a drained one. And at launch one is mounted
 * more often than not — the app reopens into the workout it was killed in — so
 * leaving a drained finish to the screen dropped it: finished on the wrist,
 * still running on the phone. The fallback takes it, and the screen is told
 * through `onWatchFinished`.
 */
export function routeWatchFinish(
  action: string,
  activeWorkoutId: string | null,
  drained = false,
): WatchFinishRoute {
  if (!COMPLETING_ACTIONS.has(action)) return 'ignore';
  if (!activeWorkoutId) return 'ignore';
  if (drained) return 'fallback';
  return claimedWorkoutId === activeWorkoutId ? 'screen' : 'fallback';
}

// --- the finish handshake (#95) ----------------------------------------------
//
// The Watch used to end its session, save the recording to Apple Health and go
// back to its Start screen the moment Finish was tapped, and only then ask the
// phone to finish. A finish that then failed on the phone left the workout
// running there with a Watch that had already stopped and saved.
//
// Now the Watch asks first and keeps recording until the phone says how it
// went. Its request carries a `finishId`; the phone answers with that id and
// `finished` or `failed`. A Watch that gets no answer in
// `WATCH_VERDICT_TIMEOUT_MS` ends and saves on its own, as it always did, so a
// phone that is out of range, suspended or on an older build cannot strand it.
//
// The id is what makes an answer safe to deliver late or twice: the Watch acts
// only on the answer to the request it is still waiting on. It is also how the
// phone tells a waiting Watch from one that is not (an older build, or one that
// could not reach the phone and has already saved): no id, no answer, and
// everything behaves as it did before.

/** How the phone's finish went, as told to the Watch. */
export type WatchFinishOutcome = 'finished' | 'failed';

/**
 * How long the Watch waits for the outcome before ending and saving anyway.
 * Mirrors `FinishHandshake.verdictTimeout` in the Watch target; the two must
 * agree, because the phone's own wait below is sized from it.
 */
export const WATCH_VERDICT_TIMEOUT_MS = 8_000;

// How long the phone waits for the Watch to confirm it saved the HKWorkout
// before asking Health and, finding nothing, writing the workout itself. The
// confirmation is a WatchConnectivity message, near-instant while the Watch is
// reachable, so this only elapses in full when the Watch did not save or could
// not say so. Erring toward writing on timeout risks a rare duplicate but never
// a lost workout.
const WATCH_SAVE_WAIT_MS = 10_000;

/**
 * How long a finish waits for the Watch's "saved" confirmation.
 *
 * A Watch that ended its session before asking has saved by the time the phone
 * starts waiting. One that is waiting for the outcome saves only after the
 * outcome reaches it, and if that message is lost, only once its own timeout
 * has run out. The phone has to still be listening then: giving up first means
 * asking Health for a recording that has not synced over yet, finding nothing,
 * and writing a second entry. So the wait covers the Watch's whole timeout and
 * then the usual allowance for the save and its confirmation.
 */
/**
 * Whether an Apple Watch may have recorded this workout, and so may save it to
 * Health itself: the phone saw its live metrics, or the Ischys Watch app is
 * installed on a paired Watch. The second covers a finish whose screen never
 * saw the metrics — the app relaunched mid-workout, or they never reached the
 * phone — which used to make the phone write at once, beside the Watch's own
 * save (#167). Waiting when no Watch recorded costs only a few seconds before
 * a write nobody is watching. Only an Apple Watch saves; off iOS it is false.
 */
export function watchMayHaveSaved(i: {
  seenRecording: boolean;
  ios: boolean;
  watchAppInstalled: boolean;
}): boolean {
  if (i.seenRecording) return true;
  return i.ios && i.watchAppInstalled;
}

export function watchSaveWaitMs(watchAwaitsOutcome: boolean): number {
  return watchAwaitsOutcome ? WATCH_VERDICT_TIMEOUT_MS + 12_000 : WATCH_SAVE_WAIT_MS;
}

// --- a finish started on the phone (#167) ------------------------------------
//
// Finishing on the phone used to send the Watch a plain "stop" and then wait
// ten seconds for its "saved", writing its own entry when none came. While the
// Watch app sits in the background with the wrist down, iOS often reports it
// unreachable, so the stop was queued and reached the Watch whenever it next
// woke, long after the phone had written. The Watch then saved its recording
// too: two entries, and a phone that is not allowed to read workouts can
// never find the second to take its own back.
//
// So the two now agree on ONE writer at the moment of the finish, and that
// agreement needs no Health read:
//
// - The Watch can be reached now: it answers the stop at once, saying whether
//   it has a recording it is saving. If it is, it is the writer and the phone
//   only waits to hear it saved (or that the save failed).
// - It cannot (unreachable, the send failed, no answer in time): the phone
//   writes now and the queued command is a discard, so whenever the Watch
//   does get it, it throws its recording away instead of saving a second one.
//   Unless the phone will not write at all (Health not connected or writing
//   off): then the Watch's recording is the only entry, and it saves.

/** What became of the Watch when the phone finished (`endWatchWorkout`). */
export type WatchHandoff =
  /** It answered: it has a recording, and is ending and saving it. */
  | 'watchSaves'
  /** It answered: it has no recording to save. */
  | 'noSession'
  /** It could not answer now; the command was queued for when it can. */
  | 'queued'
  /** No paired Watch with the Ischys app. */
  | 'none';

/**
 * How long a phone finish waits for a Watch that said it is saving. It ends
 * its session (HealthKit confirms in about two seconds, and gives up at six),
 * saves, and then confirms over the link it has just answered on, so this is
 * reached only when the confirmation is lost; the Watch reports a failed save
 * itself.
 */
export const WATCH_SAVE_AFTER_HANDOFF_MS = 45_000;

/**
 * What a phone finish does about Health given the handoff: `waitMs` is how
 * long to wait for the Watch's save before writing, null to write at once;
 * `recheck`, whether to look again later for a Watch recording beside an
 * entry the phone wrote.
 */
export function phoneFinishPlan(handoff: WatchHandoff): {
  waitMs: number | null;
  recheck: boolean;
} {
  switch (handoff) {
    case 'watchSaves':
      return { waitMs: WATCH_SAVE_AFTER_HANDOFF_MS, recheck: true };
    case 'queued':
      return { waitMs: null, recheck: true };
    case 'noSession':
      // No session held is not proof of no recording: a Watch that ended its
      // own session a moment ago (it could not reach the phone to ask, and
      // queued its Finish) answers "saving" only while that save is under
      // way, and nothing once it is done, though its report may still be on
      // its way. So the phone writes, and looks again later; the report,
      // when it comes, takes the phone's entry back (lateWatchSave.ts).
      return { waitMs: null, recheck: true };
    default:
      return { waitMs: null, recheck: false };
  }
}

/**
 * The command queued for a Watch the phone could not reach as it finished: a
 * discard when the phone writes the entry itself, so the Watch does not save
 * a second one; a stop otherwise, so its recording is the entry.
 */
export function phoneFinishFallback(phoneWillWrite: boolean): 'stop' | 'discard' {
  return phoneWillWrite ? 'discard' : 'stop';
}

/**
 * The id of the finish request in a Watch action, when the Watch is waiting to
 * hear how it went; null when it is not waiting, or the action is not a Finish.
 */
export function finishRequestId(action: { action: string; finishId?: unknown }): string | null {
  if (action.action !== 'end') return null;
  return typeof action.finishId === 'string' && action.finishId.length > 0
    ? action.finishId
    : null;
}

/** The outcome message for a waiting Watch, or null when it is not waiting. */
export function finishVerdict(
  outcome: WatchFinishOutcome,
  finishId: string | null,
): { finishVerdict: WatchFinishOutcome; finishId: string } | null {
  return finishId ? { finishVerdict: outcome, finishId } : null;
}

/**
 * What to push to the Watch with an outcome: the workout state, when there is
 * one to show, carrying the outcome for a Watch that is waiting. Null when
 * there is nothing to send. Travelling in one message means the Watch cannot
 * get the state without the outcome, or the other way round.
 */
export function withFinishVerdict<S extends Record<string, unknown>>(
  state: S | null,
  outcome: WatchFinishOutcome,
  finishId: string | null,
): Record<string, unknown> | null {
  const verdict = finishVerdict(outcome, finishId);
  if (!verdict) return state;
  return { ...state, ...verdict };
}

/**
 * Which Watch, if any, a finish on the workout screen has to deal with.
 *
 * `fromWatch` and `requestId` describe the call that started the finish.
 * `joinedId` is the id of a Watch request that arrived while that finish was
 * already in flight and was turned away: Finish tapped on the phone and then on
 * the Watch during the write. That Watch is waiting just the same, and with
 * nothing sent it would time out, save and go back to Start while a failed
 * finish left the workout running on the phone.
 *
 * `involved`: the Watch has to be put back in the workout if the finish fails.
 * `finishId`: the request it is waiting on, to answer; null when it is not
 * waiting. The Watch waits on one request at a time, so a later id replaces an
 * earlier one.
 */
export function watchAwaitingFinish(
  fromWatch: boolean,
  requestId: string | null,
  joinedId: string | null,
): { involved: boolean; finishId: string | null } {
  return { involved: fromWatch || joinedId != null, finishId: joinedId ?? requestId };
}
