/**
 * Bridges Ischys workouts to Health: Apple Health on iOS, Health Connect on
 * Android. The comments below speak of HealthKit, where all of this began;
 * the Android module answers the same calls, and where it behaves differently
 * the comment says so.
 *
 * The Health settings screen and the workout-finish flow both touch these keys,
 * so they live here once rather than in two places that can drift.
 */
import * as SecureStore from './secureStore';
import { Platform } from 'react-native';

import * as Health from '../../modules/health';
import { getDashboard, listWorkouts } from '../api/workouts';
import {
  getWorkoutHealthEntry,
  healthEntriesSince,
  healthEntryHeldByAnother,
  recordedHealthUuids,
  recentWorkoutSpans,
  setWorkoutHealthEntry,
} from '../data/healthEntryRepo';
import { setWorkoutCalories, writeHeartRate } from '../data/workoutsRepo';
import { deviceDb } from '../db/client';
import {
  duplicateCheckFor,
  duplicateCheckSince,
  entryAfterDuplicateCheck,
  entryAfterLookup,
  entryAfterReplace,
  entryAtFinish,
  healthReplacement,
  healthWindow,
  lookupAccepted,
  needsLookup,
  type HealthEditState,
  type RecordedEntry,
  type PlannedWhen,
} from '../domain/healthEntry';
import { activeProfile, isOwnerActive, onProfileSwitch } from './activeProfile';
import { acceptsWatchMessage, createInFlight } from './ownerHealthGate';
import { recordReadReceipt } from './healthReceipts';
import { getBodyweightKg, setBodyweightKg } from './bodyweight';
import { healthEnergy, storedCalories } from '../domain/calorieSelection';
import { parseIosMajor, type SourceEnv } from './calorieSource';
import { createCalorieTracker, type CalorieFinish } from './calorieTracker';
import { phoneEntryWrite } from './phoneSessionFinish';
import {
  phoneFinishFallback,
  phoneFinishPlan,
  watchMayHaveSaved,
  watchSaveWaitMs,
  type WatchHandoff,
} from './watchFinish';
import { createWatchSaveLog } from './watchSave';
import {
  afterOwnRemoval,
  freshLateSaves,
  lateSaveStep,
  parseLateSaves,
  rememberLateSave,
  watchSaveFrom,
  type LateSave,
} from './lateWatchSave';
import { buildOffWatchState } from './watchState';
import { profileNameLabel } from '../i18n/defaultLabels';
import {
  createWearSessionLog,
  parseWearSession,
  WEAR_SESSION_WAIT_MS,
  withWearSession,
  workoutForSession,
} from './wearSession';

// Plausible human heart-rate bounds. A stray sample outside this range is
// dropped rather than persisted.
const HR_MIN = 20;
const HR_MAX = 250;

export const HEALTH_KEYS = {
  connected: 'ischys.healthConnected',
  lastSync: 'ischys.healthLastSync',
  written: 'ischys.healthWorkoutsWritten',
  writeWorkouts: 'ischys.healthPref.writeWorkouts',
  readHR: 'ischys.healthPref.readHR',
  readBody: 'ischys.healthPref.readBody',
  readEnergy: 'ischys.healthPref.readEnergy',
  /** Watch saves kept until a phone copy of the same workout is dealt with
   *  (#167; lateWatchSave.ts). The device's, like the Health entries. */
  lateWatchSaves: 'ischys.healthLateWatchSaves',
} as const;

/** True when Health exists on this device: HealthKit, or Health Connect. */
export function isHealthAvailable(): boolean {
  return Health.isAvailable();
}

/**
 * Shows the system's Health permission screen and records that the user
 * connected. Returns false when Health is unavailable (simulator, no build, an
 * Android without Health Connect).
 *
 * On iOS "connected" means "the user went through the prompt" — HealthKit
 * hides read grants, so we cannot claim more. A denied write just no-ops. On
 * Android it means they allowed at least one thing: Health Connect reports
 * every grant, and allowing nothing leaves nothing to be connected to.
 */
export async function connectHealth(): Promise<boolean> {
  // Health is the phone owner's only (#117).
  if (!isOwnerActive()) return false;
  if (!Health.isAvailable()) return false;
  const answered = await Health.requestAuthorization();
  if (!answered) return false;
  await SecureStore.setItemAsync(HEALTH_KEYS.connected, '1');
  await SecureStore.setItemAsync(HEALTH_KEYS.lastSync, new Date().toISOString());
  return true;
}

/** A pref defaults ON: only an explicit "0" disables it. */
const prefOn = (v: string | null): boolean => v !== '0';

// How long the phone waits for the Watch to confirm it saved the HKWorkout
// before writing the workout itself is `watchSaveWaitMs` (watchFinish.ts): it
// depends on whether the Watch has saved already or is waiting to be told the
// finish worked.

// Health is the phone owner's only (#117), so everything below that stores or
// reads a workout goes through `deviceDb`, the owner's file, never `db`: a
// finish sync can outlive a switch to someone else's profile (Ruling R11).
// Switching is not held up for it. While one runs, the Watch's messages it
// waits on are still taken in (ownerHealthGate.ts).
const ownerFinishes = createInFlight();

// The Watch's "saved its HKWorkout" confirmations, and the wait on them.
const watchSaves = createWatchSaveLog();
let watchSaveListening = false;

/**
 * Subscribe once (app-lifetime) to the Watch's save confirmation.
 *
 * A finish calls this before it writes to the database, and only syncs to
 * Health once that write has succeeded. A Watch that ended the session itself
 * (it could not reach the phone to ask, gave up waiting for the outcome, or
 * predates asking) confirms its save while the write is still running, and
 * with nothing listening yet that confirmation would be lost.
 */
export function ensureWatchSaveListener(): void {
  if (watchSaveListening) return;
  watchSaveListening = true;
  Health.addWatchActionListener((a) => {
    // The Watch records the owner's workouts only (#117). Anything it says
    // while someone else's profile is active is stale, unless an owner's
    // finish begun before the switch is still waiting on it.
    if (!acceptsWatchMessage(isOwnerActive(), ownerFinishes.pending())) return;
    watchSaves.note(a);
    noteLateWatchSave(a, Date.now());
    noteWearSession(a);
  });
}

// What a Wear OS watch's session measured (wearSession.ts): the counterpart of
// the Apple Watch's save confirmation above, heard by the same listener.
const wearSessions = createWearSessionLog();

// What the Watch reported belongs to the previous profile's workouts (#117).
// A finish still waiting on it keeps waiting; see `forget`. `healthEdits` is
// an ordering queue, not data, and the theme and listener flag are the device's.
// Kept while an owner's finish runs: it may be what that finish is waiting
// for, and only an owner's finish ever reads it.
onProfileSwitch(() => {
  if (ownerFinishes.pending()) return;
  watchSaves.forget();
  wearSessions.forget();
});

/**
 * Takes in a Wear OS watch's `sessionMetrics`; ignores every other action.
 *
 * Recorded, for a finish that is waiting to write the workout to Health
 * Connect with its energy; and its heart rate stored on the workout at once.
 * At once, because the finish is not always there to do it: the numbers can
 * arrive after the finish has stopped waiting, before a finish that has not
 * happened yet, or at a launch with the workout long over.
 */
function noteWearSession(a: Health.WatchAction): void {
  // The owner's only (#117), but heard by an owner's finish still running
  // after a switch; its heart rate goes to the owner's file either way.
  if (!acceptsWatchMessage(isOwnerActive(), ownerFinishes.pending())) return;
  const session = parseWearSession(a);
  if (!session) return;
  wearSessions.note(session);
  if (session.avgHr == null || session.maxHr == null) return;
  const hr = { avg_hr: session.avgHr, max_hr: session.maxHr };
  void (async () => {
    try {
      if (!prefOn(await SecureStore.getItemAsync(HEALTH_KEYS.readHR))) return;
      // Whatever its status: the Watch can end before the phone has finished.
      const recent = await recentWorkoutSpans(20, deviceDb);
      const id = workoutForSession(
        session,
        recent
          .filter((w) => w.status !== 'discarded')
          .map((w) => ({
            id: w.id,
            startedAt: w.startedAt,
            // A finished workout ended its length after it began.
            endedAt: w.status === 'active' ? null : w.startedAt + w.durationSeconds * 1000,
          })),
        Date.now(),
      );
      if (id) await writeHeartRate(id, hr, deviceDb);
    } catch {
      // The workout is stored either way; it just carries no heart rate.
    }
  })();
}

/**
 * Reconciles a finished workout with Apple Health, if the user connected it.
 * Reads the metrics a Watch recorded for the session, saves the workout (with
 * energy) when writing is on, records which Health entry is this workout's and
 * who wrote it (#90), and uploads avg/max HR to the server when HR reading is
 * on.
 *
 * Best-effort throughout: it must never throw into the finish flow, so a Health
 * failure cannot stop a workout from being saved to the server.
 */
export async function syncFinishedWorkout(
  workoutId: string | null,
  startedAtMs: number,
  endedAtMs: number,
  /** True when an Apple Watch ran the session. It's then the primary writer of
   *  the HKWorkout (with HR and energy) — but the phone verifies the save and
   *  writes the workout itself if the Watch never confirms, so a finished workout
   *  is never silently lost. */
  watchWasActive = false,
  /** When the finish began, if that was before this call (the database write
   *  comes first). A Watch confirmation from then on is this session's, so one
   *  that landed during the write still counts. For a finish drained at launch
   *  (`consumeWatchActions`) it is the drain's `heardAt` instead, so that a
   *  confirmation buffered alongside it counts too. */
  finishBeganAtMs = Date.now(),
  /** True when the Watch asked for this finish and is keeping its session
   *  running until it hears the outcome (#95). It then saves later than a
   *  Watch that was told to stop, or stopped itself, so the wait for its
   *  confirmation is longer (`watchSaveWaitMs`). */
  watchAwaitsOutcome = false,
  /** True when a Wear OS watch recorded the session. It saves nothing itself:
   *  it sends what it measured, and this waits a moment for that so the entry
   *  the phone writes carries the energy (`noteWearSession` has stored the
   *  heart rate by then, connected to Health or not). */
  wearWasActive = false,
  /** For a finish started on the phone: what the Watch said when it was told
   *  to stop (`endWatchForPhoneFinish`). It decides who writes, in place of
   *  `watchWasActive` and `watchAwaitsOutcome`. */
  phoneHandoff?: Promise<WatchHandoff>,
  /** What `endWorkoutCalories` gave for this workout, when it was tracked:
   *  the finish reading and the stopped phone session's totals. The session
   *  is saved only where the phone writes the entry, and discarded on every
   *  other path, so it never makes a second entry. */
  calories?: CalorieFinish,
): Promise<void> {
  // Health is the phone owner's only (#117): a client's workout must never
  // land in the owner's Health data or rings.
  if (!isOwnerActive()) {
    // There is no session for another profile, but one must never outlive this.
    dropWorkoutCalories(calories);
    return;
  }
  // Counted as running until it ends, so a switch to someone else's profile
  // meanwhile still lets the Watch's answers through to it.
  return ownerFinishes.run(() =>
    finishSync(
      workoutId,
      startedAtMs,
      endedAtMs,
      watchWasActive,
      finishBeganAtMs,
      watchAwaitsOutcome,
      wearWasActive,
      phoneHandoff,
      calories,
    ),
  );
}

/** `syncFinishedWorkout` itself, for the owner. */
async function finishSync(
  workoutId: string | null,
  startedAtMs: number,
  endedAtMs: number,
  watchWasActive: boolean,
  finishBeganAtMs: number,
  watchAwaitsOutcome: boolean,
  wearWasActive: boolean,
  phoneHandoff: Promise<WatchHandoff> | undefined,
  calories: CalorieFinish | undefined,
): Promise<void> {
  // Whether the phone session (if any) was saved, or tried to be. Every path
  // that leaves it unsaved, early returns and failures included, discards it
  // (the `finally`): never left running, never saved where the phone does not
  // write.
  let sessionSettled = false;
  try {
    // Before anything else, and whether or not Health is connected: the
    // numbers arrive about now and must not be missed.
    if (wearWasActive) ensureWatchSaveListener();
    if (!Health.isAvailable()) return;
    // Begin listening for the Watch's save confirmation immediately, before any
    // await, so a fast confirmation can't slip past while we read prefs/metrics.
    const finishedAt = finishBeganAtMs;
    let watchSavePromise: Promise<boolean> = Promise.resolve(false);
    // Whether to look again later for a Watch recording beside an entry the
    // phone writes below.
    let recheck = false;
    if (phoneHandoff) {
      // Finished on the phone: the Watch has said, or been told, whether it
      // saves (`endWatchForPhoneFinish`). Exactly one of the two writes, and
      // nothing here depends on being able to read the Watch's workouts.
      ensureWatchSaveListener();
      watchSavePromise = phoneHandoff.then((handoff) => {
        const plan = phoneFinishPlan(handoff);
        recheck = plan.recheck;
        return plan.waitMs == null ? false : watchSaves.wait(finishedAt, plan.waitMs);
      });
    } else {
      // Not only a Watch this finish saw recording: an installed Watch app may
      // have been, unseen, and will save its own copy (#167).
      recheck = watchMayHaveSaved({
        seenRecording: watchWasActive,
        ios: Platform.OS === 'ios',
        watchAppInstalled: Health.isWatchAppInstalled(),
      });
      if (recheck) {
        ensureWatchSaveListener();
        watchSavePromise = watchSaves.wait(finishedAt, watchSaveWaitMs(watchAwaitsOutcome));
      }
    }

    const [connected, writePref, hrPref] = await Promise.all([
      SecureStore.getItemAsync(HEALTH_KEYS.connected),
      SecureStore.getItemAsync(HEALTH_KEYS.writeWorkouts),
      SecureStore.getItemAsync(HEALTH_KEYS.readHR),
    ]);
    if (connected !== '1') return;

    const wearSession = wearWasActive
      ? await wearSessions.wait(startedAtMs, endedAtMs, WEAR_SESSION_WAIT_MS)
      : null;
    const metrics = withWearSession(
      await Health.readWorkoutMetrics(startedAtMs, endedAtMs),
      wearSession,
    );

    // Honest read-receipts: HealthKit hides read grants, so the Health screen
    // shows when data last actually ARRIVED instead of a fake granted/denied.
    // A metric coming back non-null here is a real read from HealthKit.
    if (metrics.avgHr != null && metrics.avgHr >= HR_MIN && metrics.avgHr <= HR_MAX) {
      await recordReadReceipt('readHR', `${Math.round(metrics.avgHr)} bpm`);
    }
    if (metrics.energyKcal != null && metrics.energyKcal > 0) {
      await recordReadReceipt('readEnergy', `${Math.round(metrics.energyKcal)} cal`);
    }

    // Energy a Watch measured for this workout: on iOS the read above counts
    // Watch samples only; on Android only what the Wear session sent, never
    // another app's Health Connect energy over the window.
    const measuredKcal =
      Platform.OS === 'ios' ? metrics.energyKcal : (wearSession?.energyKcal ?? null);
    const energy = healthEnergy(measuredKcal, calories?.reading ?? null);

    // The value finishWorkout stored, refined: a Watch's total replaces it; a
    // measured phone reading takes the session's final total. Whether or not
    // writing is on, like the heart rate below.
    const phoneFinal = calories?.phoneTotals
      ? ((await calories.phoneTotals.catch(() => null))?.kcal ?? null)
      : null;
    const refined = storedCalories({
      finish: calories?.reading ?? null,
      watchKcal: measuredKcal,
      phoneFinalKcal: phoneFinal,
    });
    if (refined && workoutId) await setWorkoutCalories(workoutId, refined, deviceDb).catch(() => {});
    if (phoneFinal != null && phoneFinal > 0 && calories?.reading && !calories.reading.estimated) {
      await recordReadReceipt('readEnergy', `${Math.round(phoneFinal)} cal`);
    }

    if (prefOn(writePref)) {
      // The Watch owns the write only when it confirms it saved. If it was
      // recording but never confirms (auth failure, crash, an odd end), waiting
      // times out and the phone writes the (energy-less) workout itself rather
      // than lose it. With no Watch, the phone writes straight away.
      const watchSaved = await watchSavePromise;
      // A timeout is not proof the Watch failed to save — only that it failed to
      // say so in time, which is common: `workoutSaved` travels over
      // WatchConnectivity, and with the phone app not frontmost (the usual case
      // when the workout was ended FROM the Watch) it falls back to
      // `transferUserInfo` and is queued until the phone next runs. The
      // HKWorkout is already in Health by then and writing another puts the
      // session in Fitness twice. HealthKit is the authority, so ask it before
      // writing — and it also covers a phone-side sync that ran twice.
      //
      // The same question says which entry is this workout's. The Watch's own
      // message is the better answer when it has one: its UUID is exact, and it
      // does not depend on the recording having synced to this phone yet, which
      // can lag the confirmation. So Health is asked only when that is missing.
      const watchUuid = watchSaved ? watchSaves.uuid : null;
      let found =
        watchSaved && watchUuid ? null : await Health.findWorkout(startedAtMs, endedAtMs);
      let phoneSaved: { saved: boolean; uuid: string | null } | null = null;
      if (!(watchSaved || found)) {
        // The phone writes (sessionDisposition 'save'): through its own workout
        // session when one ran, which then asks Health again before any
        // fallback write (phoneSessionFinish.ts), else the plain write. A write
        // Health refuses outright rejects (on Android that includes the user
        // not allowing it); it must not skip the heart-rate upload below. The
        // session's entry is written on the iPhone, so it is the phone's to
        // every #167 backstop, exactly like a plain write.
        const topUp = calories?.topUp ?? { kcal: 0, estimated: false };
        const written = await phoneEntryWrite({
          phoneTotals: calories?.phoneTotals ?? null,
          savePhoneSession: () => Health.savePhoneSession(topUp.kcal, topUp.estimated),
          lookup: () => Health.lookupWorkout(startedAtMs, endedAtMs),
          // After a session its own samples are already in Health: the entry
          // then carries only the estimate's top-up, so energy is not doubled.
          saveWorkout: (afterSession) =>
            afterSession
              ? Health.saveWorkout(startedAtMs, endedAtMs, topUp.kcal, topUp.estimated)
              : Health.saveWorkout(startedAtMs, endedAtMs, energy.kcal, energy.estimated),
          wait: (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
        });
        sessionSettled = written.sessionSettled;
        found = written.found ?? found;
        phoneSaved = written.phoneSaved;
      }
      const entry = entryAtFinish({ watchConfirmed: watchSaved, watchUuid, found, phoneSaved });
      // The phone wrote its own entry although the Watch was recording: the
      // recording is likely on its way over. Look again once it has had time
      // to arrive, and take the phone's copy back if it has (#167).
      if (recheck && entry?.writer === 'phone') {
        setTimeout(() => void removeWatchDuplicates({ force: true }), DUPLICATE_RECHECK_AFTER_FINISH_MS);
      }
      if (entry) {
        // Kept with the workout, so an edit to its time knows whether there is
        // an entry to move and whether it is Ischys's to move. Failing to
        // record it only means it is looked up later instead.
        if (workoutId) await setWorkoutHealthEntry(workoutId, entry, deviceDb).catch(() => {});
        // The Watch's save may have been heard already, too late for the wait
        // above: that makes this entry a second one, and it is taken back.
        if (entry.writer === 'phone') void settleLateWatchSaves();
        await SecureStore.setItemAsync(HEALTH_KEYS.lastSync, new Date().toISOString());
        const prev = Number(await SecureStore.getItemAsync(HEALTH_KEYS.written)) || 0;
        await SecureStore.setItemAsync(HEALTH_KEYS.written, String(prev + 1));
      }
    }

    // Persist HR aggregates so the summary and history carry them. Drop obviously
    // bogus readings: both values must be in range, and the average can't exceed
    // the max.
    if (
      prefOn(hrPref) &&
      workoutId &&
      metrics.avgHr != null &&
      metrics.maxHr != null &&
      metrics.avgHr >= HR_MIN &&
      metrics.avgHr <= HR_MAX &&
      metrics.maxHr >= HR_MIN &&
      metrics.maxHr <= HR_MAX &&
      metrics.avgHr <= metrics.maxHr
    ) {
      await writeHeartRate(
        workoutId,
        { avg_hr: metrics.avgHr, max_hr: metrics.maxHr },
        deviceDb,
      ).catch(() => {});
    }
  } catch {
    // A Health failure must not break finishing a workout.
  } finally {
    if (calories && !sessionSettled) dropWorkoutCalories(calories);
    else if (calories) workoutCalories.settled(calories);
  }
}

// --- editing a finished workout (#90) ----------------------------------------

/** A workout's time as stored: what its Health entry was written over. */
type StoredWhen = { startedAt: number; durationSeconds: number; endedAt: number | null };

const NO_HEALTH: HealthEditState = { connected: false, entry: null, canWrite: false };

// Everything that reads or writes a workout's Health entry for an edit runs
// one at a time, in the order it was asked for. A second save must see the
// UUID the first one stored, not the entry it has just deleted; and a lookup
// started when the edit screen opened must not finish after a save's replace
// and write the replaced entry's UUID back.
let healthEdits: Promise<unknown> = Promise.resolve();

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = healthEdits.then(job);
  healthEdits = run.catch(() => {});
  return run;
}

/**
 * What an edit needs to know about a workout's Health entry: whether Health is
 * connected, which entry is the workout's and who wrote it, and whether Ischys
 * may write. domain/healthEntry.ts turns this into the Date & time sheet's line
 * and into whether Save replaces the entry.
 *
 * A workout finished before entries were recorded has nothing stored. Health
 * is then asked for Ischys's entry over the workout's stored window, and what
 * it holds is stored — if it can only be this workout's (`lookupAccepted`) —
 * so the question is asked once. `stored` must be the time as it was BEFORE
 * any edit: that is where the entry is.
 *
 * Takes its turn behind any replace still running, and reads what is stored
 * only then, so the newest stored value is the one it sees and keeps.
 *
 * Never throws; on any failure the answer is "no entry", which shows no line
 * and changes nothing.
 */
export function loadHealthEditState(
  workoutId: string,
  stored: StoredWhen,
): Promise<HealthEditState> {
  // A lookup would store an owner's Health entry on a client's workout (#117).
  if (!isOwnerActive()) return Promise.resolve(NO_HEALTH);
  return inTurn(() => readHealthEditState(workoutId, stored));
}

/** `loadHealthEditState` itself. Only ever called from inside a turn. */
async function readHealthEditState(
  workoutId: string,
  stored: StoredWhen,
): Promise<HealthEditState> {
  try {
    if (!Health.isAvailable()) return NO_HEALTH;
    const [connected, writePref] = await Promise.all([
      SecureStore.getItemAsync(HEALTH_KEYS.connected),
      SecureStore.getItemAsync(HEALTH_KEYS.writeWorkouts),
    ]);
    if (connected !== '1') return NO_HEALTH;

    let entry = await getWorkoutHealthEntry(workoutId, deviceDb);
    if (needsLookup(entry)) {
      const window = healthWindow(stored);
      const found = window ? await Health.findWorkout(window.startedAt, window.endedAt) : null;
      // Overlapping the window is not enough to call an entry this workout's:
      // what is stored here is what a later edit moves.
      if (
        found &&
        lookupAccepted({
          workoutStartedAt: stored.startedAt,
          found,
          heldByAnother: await healthEntryHeldByAnother(found.uuid, workoutId, deviceDb),
        })
      ) {
        entry = entryAfterLookup(entry, found);
        await setWorkoutHealthEntry(workoutId, entry, deviceDb).catch(() => {});
      }
    }
    // Both switches: Ischys's own "write workouts" setting, and iOS's grant.
    return { connected: true, entry, canWrite: prefOn(writePref) && Health.canWriteWorkouts() };
  } catch {
    return NO_HEALTH;
  }
}

/**
 * Brings Apple Health in step with an edit that has ALREADY been committed.
 *
 * Only when the edit changed the date, the start or the duration, the entry is
 * one the phone wrote, and writing is allowed: that entry is replaced with one
 * over the new start and end, and its new UUID stored. A Watch recording, a
 * denied write, and every edit to sets alone leave Health exactly as it is.
 * So does a replace that could not be carried out — Health not answering on a
 * locked phone, say: the entry stays on record and the next edit to the
 * workout's time tries again.
 *
 * Best-effort, like the finish path: it never throws, and nothing it does or
 * fails to do can undo the save that came before it.
 *
 * `stored` is the workout's time before the edit; `plan` the edit's time fields.
 */
export function syncEditedWorkout(
  workoutId: string,
  stored: StoredWhen,
  plan: PlannedWhen,
): Promise<void> {
  // Only the owner's workouts are in Health (#117).
  if (!isOwnerActive()) return Promise.resolve();
  // Set edits never touch Health, and never ask it anything either.
  if (plan.endedAt == null) return Promise.resolve();
  return inTurn(async () => {
    try {
      const state = await readHealthEditState(workoutId, stored);
      const target = healthReplacement(state, plan, stored);
      if (!target || !state.entry) return;
      const outcome = await Health.replaceWorkout(target.uuid, target.startedAt, target.endedAt);
      await setWorkoutHealthEntry(workoutId, entryAfterReplace(state.entry, outcome), deviceDb);
      if (outcome.status === 'replaced') {
        await SecureStore.setItemAsync(HEALTH_KEYS.lastSync, new Date().toISOString());
      }
    } catch {
      // A Health failure must not surface as a failed edit.
    }
  });
}

/**
 * Asks for the Health types the phone app has never asked about, when the
 * owner connected Health on a build that asked for fewer (#167).
 *
 * iOS prompts only on `requestAuthorization`, and only for undecided types,
 * and the app asks only when Health is connected. Someone who connected on an
 * older build, or whose only prompt came from the Watch app, has never been
 * asked to let the phone read workouts. Without that, the Watch's recordings
 * are invisible to the phone: it cannot tell the Watch saved, writes its own
 * copy of every Watch session, and cannot take the copy back.
 *
 * The sheet lists only what is new and shows once; a type the user turned
 * down is decided, and never asked again. iOS only, the owner only, and only
 * while connected. Never throws.
 */
export async function askForMissingHealthAccess(): Promise<void> {
  if (Platform.OS !== 'ios' || !isOwnerActive() || !Health.isAvailable()) return;
  try {
    if ((await SecureStore.getItemAsync(HEALTH_KEYS.connected)) !== '1') return;
    if (!(await Health.shouldRequestAuthorization())) return;
    await Health.requestAuthorization();
  } catch {
    // Asked again on the next launch.
  }
}

// --- a phone copy of a Watch recording (#167) ---------------------------------

/** How long after a finish the phone looks again for the Watch's recording. */
const DUPLICATE_RECHECK_AFTER_FINISH_MS = 3 * 60_000;
/** At most one sweep per this long, unless one is asked for after a finish. */
const DUPLICATE_SWEEP_MIN_GAP_MS = 10 * 60_000;
let lastDuplicateSweep = 0;
let duplicateSweep: Promise<void> | null = null;

/**
 * Deletes the phone's own Health entry for each recent workout whose Watch
 * recording has since reached Health, so the session is listed once (#167).
 *
 * The phone writes an entry when the Watch has not confirmed its save within
 * a few seconds and Health on the phone does not have the recording yet. That
 * keeps a workout from being lost, but the recording often arrives minutes
 * later, and then the session shows twice in Health and Fitness. This takes
 * the stand-in back once the recording is there, and records the recording
 * as the workout's entry. The recording itself is never touched.
 *
 * Runs at launch, on coming to the foreground, and a few minutes after a
 * finish in which the phone wrote its own entry. Takes its turn with the edit
 * path, which reads and writes the same record. Stops at the first check
 * Health could not answer — a locked phone refuses every one — and tries again
 * next time. Never throws.
 */
export function removeWatchDuplicates(opts?: { force?: boolean }): Promise<void> {
  if (Platform.OS !== 'ios' || !Health.isAvailable()) return Promise.resolve();
  // One already running may have started before what a forced call is for
  // (the recording arriving): go again once it is done.
  if (duplicateSweep) {
    return opts?.force ? duplicateSweep.then(() => removeWatchDuplicates(opts)) : duplicateSweep;
  }
  const now = Date.now();
  if (!opts?.force && now - lastDuplicateSweep < DUPLICATE_SWEEP_MIN_GAP_MS) {
    return Promise.resolve();
  }
  duplicateSweep = inTurn(() => sweepWatchDuplicates(now))
    .then((done) => {
      // Only a sweep Health answered holds the next one off. One a locked
      // phone cut short leaves the next foreground free to try again.
      if (done) lastDuplicateSweep = now;
    })
    .finally(() => {
      duplicateSweep = null;
    });
  return duplicateSweep;
}

/** True when every candidate was checked; false when Health could not answer. */
async function sweepWatchDuplicates(now: number): Promise<boolean> {
  try {
    if ((await SecureStore.getItemAsync(HEALTH_KEYS.connected)) !== '1') return true;
    // From Health, not from what the app recorded: an entry written before the
    // app recorded entries is a duplicate all the same.
    const phoneEntries = await Health.phoneWorkoutEntries(duplicateCheckSince(now));
    if (phoneEntries == null) return false;
    if (phoneEntries.length === 0) return true;
    const recorded: RecordedEntry[] = await recordedHealthUuids(deviceDb);
    for (const uuid of phoneEntries) {
      const { holderId, held } = duplicateCheckFor(uuid, recorded);
      const outcome = await Health.removeIfWatchRecorded(uuid, held);
      if (outcome.status === 'failed' || outcome.status === 'unavailable') return false;
      if (!holderId) continue;
      const entry = { uuid, writer: 'phone' } as const;
      const next = entryAfterDuplicateCheck(entry, outcome);
      if (next === entry) continue;
      await setWorkoutHealthEntry(holderId, next, deviceDb);
      // What the workout holds now is what the rest of the sweep must respect.
      const at = recorded.findIndex((r) => r.id === holderId && r.uuid === uuid);
      if (at >= 0) recorded.splice(at, 1);
      if (next?.uuid) recorded.push({ id: holderId, uuid: next.uuid });
    }
    return true;
  } catch {
    // Best-effort: a duplicate left in place is what there was before.
    return false;
  }
}

// --- a Watch save heard after the phone wrote (#167) ---------------------------

/**
 * Keeps a Watch save that says when its recording ran, and deals with it
 * (`settleLateWatchSaves`). Every save is kept, not only one heard after the
 * phone wrote: which came first is not known here, and a save whose workout
 * the Watch's entry is already recorded on is simply dropped.
 */
function noteLateWatchSave(a: Health.WatchAction, heardAt: number): void {
  if (Platform.OS !== 'ios') return;
  const save = watchSaveFrom(a, heardAt);
  if (!save) return;
  void inTurn(async () => {
    try {
      const kept = parseLateSaves(await SecureStore.getItemAsync(HEALTH_KEYS.lateWatchSaves));
      await SecureStore.setItemAsync(
        HEALTH_KEYS.lateWatchSaves,
        JSON.stringify(rememberLateSave(kept, save, Date.now())),
      );
    } catch {
      // Unstorable: dealt with now if it can be, and otherwise lost, which
      // leaves the second entry there was before.
    }
  }).then(() => settleLateWatchSaves(save));
}

/**
 * Takes back the phone's own Health entry for each workout the Watch has said
 * it saved a recording of, so the workout is listed once (#167). Needs only
 * write access: an app may delete what it wrote itself. Which workout a save
 * is about is decided in lateWatchSave.ts, and nothing else is ever touched.
 *
 * Runs when a save is heard, when a finish has written the phone's entry, and
 * at launch and on coming to the foreground: a locked phone's Health refuses
 * the delete, and the save is kept to try again. Takes its turn with the edit
 * path and the duplicate sweep, which read and write the same record. Never
 * throws.
 *
 * `unstored`: a save that could not be stored, to deal with all the same.
 */
export function settleLateWatchSaves(unstored?: LateSave): Promise<void> {
  if (Platform.OS !== 'ios' || !Health.isAvailable()) return Promise.resolve();
  return inTurn(() => settleLateSaves(unstored));
}

async function settleLateSaves(unstored?: LateSave): Promise<void> {
  try {
    const now = Date.now();
    let stored: LateSave[] = [];
    let readable = true;
    try {
      stored = parseLateSaves(await SecureStore.getItemAsync(HEALTH_KEYS.lateWatchSaves));
    } catch {
      readable = false;
    }
    const saves = freshLateSaves(stored, now);
    if (unstored && !saves.some((s) => s.uuid === unstored.uuid)) saves.push(unstored);
    if (saves.length === 0) {
      if (readable && stored.length > 0) await SecureStore.deleteItemAsync(HEALTH_KEYS.lateWatchSaves);
      return;
    }
    // A day before the earliest recording: a workout starts before its Watch
    // recording does, though never by that much.
    const since = Math.min(...saves.map((s) => s.startedAt)) - 86_400_000;
    const workouts = await healthEntriesSince(since, deviceDb);
    const left: LateSave[] = [];
    let healthAnswers = true;
    for (const save of saves) {
      const step = healthAnswers ? lateSaveStep(save, workouts) : ({ kind: 'wait' } as const);
      if (step.kind === 'settled') continue;
      if (step.kind === 'wait') {
        left.push(save);
        continue;
      }
      const { entry, done } = afterOwnRemoval(await Health.removeOwnWorkout(step.uuid), save.uuid);
      if (!done) {
        // A locked phone refuses every delete: the rest wait as well.
        healthAnswers = false;
        left.push(save);
        continue;
      }
      const workout = workouts.find((w) => w.id === step.workoutId);
      const next =
        entry === 'keepAsWatch'
          ? workout?.entry
            ? { ...workout.entry, writer: 'watch' as const }
            : null
          : entry;
      if (next) {
        await setWorkoutHealthEntry(step.workoutId, next, deviceDb);
        if (workout) workout.entry = next;
      }
    }
    if (!readable) return;
    if (left.length === 0) {
      if (stored.length > 0) await SecureStore.deleteItemAsync(HEALTH_KEYS.lateWatchSaves);
    } else {
      await SecureStore.setItemAsync(HEALTH_KEYS.lateWatchSaves, JSON.stringify(left));
    }
  } catch {
    // Kept, and tried again on the next foreground.
  }
}

/**
 * Refresh the stored bodyweight from Apple Health, when the user connected it.
 *
 * Bodyweight feeds volume for bodyweight movements, and having connected Health
 * is a clear signal they'd rather not retype it — so this keeps the setting in
 * step with Health instead of leaving it to a manual pull. A manual entry still
 * wins until Health has a newer reading, because Health is what changes.
 *
 * Best-effort and silent: no Health, no connection, or no logged weight all just
 * leave the existing value alone. Never call this inside a DB transaction — it
 * awaits SecureStore/HealthKit, which hangs expo-sqlite.
 */
export async function syncBodyweightFromHealth(): Promise<number | null> {
  // The owner's weight is not anyone else's (#117).
  if (!isOwnerActive()) return null;
  try {
    if (!Health.isAvailable()) return null;
    const connected = await SecureStore.getItemAsync(HEALTH_KEYS.connected);
    if (connected !== '1') return null;
    const kg = await Health.readBodyMass();
    if (kg == null) return null;
    // A switch while Health answered: the setting is now someone else's.
    if (!isOwnerActive()) return null;
    await setBodyweightKg(kg);
    return kg;
  } catch {
    return null;
  }
}

/**
 * Health's latest weight, in kg, for Settings to offer as the bodyweight; null
 * when there is none. Asks for the weight read first when it may not have been
 * granted: a user who connected Health before this existed won't have, and
 * iOS only prompts for undecided types. Android says what is granted, and its
 * screen lists everything still refused, so it is only shown when weight is
 * what is missing. The owner's weight only (#117): null for anyone else, with
 * no prompt.
 */
export async function readBodyweightFromHealth(): Promise<number | null> {
  if (!isOwnerActive()) return null;
  if (Platform.OS !== 'android' || !(await Health.getPermissions())?.readWeight) {
    await Health.requestAuthorization();
  }
  return Health.readBodyMass();
}

/**
 * Starts the Watch's workout session (launching the Ischys Watch app) so heart
 * rate flows without the user touching the Watch — but only when they connected
 * Health and left HR reading on. Best-effort and silent with no Watch.
 *
 * Resolves 'skipped' when it did not try, else whether the launch went
 * through: the calorie tracker starts the phone's own session at once on a
 * failed launch instead of waiting for the Watch.
 */
export async function startWatchSession(): Promise<'launched' | 'failed' | 'skipped'> {
  // The Watch records the owner's workouts only (#117).
  if (!isOwnerActive()) return 'skipped';
  if (!Health.isWatchAvailable()) return 'skipped';
  // A Wear OS watch streams over its own link, so it does not wait on a
  // Health Connect connection the way the Apple Watch waits on HealthKit.
  if (Health.watchNeedsHealth()) {
    let connected: string | null;
    let hrPref: string | null;
    try {
      [connected, hrPref] = await Promise.all([
        SecureStore.getItemAsync(HEALTH_KEYS.connected),
        SecureStore.getItemAsync(HEALTH_KEYS.readHR),
      ]);
    } catch {
      // Unreadable (a phone locked since it started): no session rather than
      // a rejection nobody awaits. The Watch can still start one itself.
      return 'skipped';
    }
    if (connected !== '1' || !prefOn(hrPref)) return 'skipped';
  }
  return (await Health.launchWatchWorkout()) ? 'launched' : 'failed';
}

// --- active calories for the workout in progress ------------------------------

/**
 * The calorie tracker for the workout in progress (calorieTracker.ts). One per
 * app: only one workout runs at a time, and a running workout blocks a profile
 * switch, so it holds nothing across one.
 */
export const workoutCalories = createCalorieTracker({
  now: () => Date.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  phone: {
    start: (at) => Health.startPhoneSession(at),
    stop: (end) => Health.stopPhoneSession(end),
    discard: () => Health.discardPhoneSession(),
  },
});

let calorieFeedsOn = false;

/**
 * Ends the calorie tracking of `workoutId` at its finish (once its write has
 * succeeded). Undefined when the tracker did not hold it (a relaunch): any
 * orphan phone session is then discarded, so the plain write stays the
 * phone's only writer. A returned finish MUST go to `syncFinishedWorkout`
 * (which saves or discards its stopped session) or to `dropWorkoutCalories`.
 */
export function endWorkoutCalories(workoutId: string, endedAtMs: number): CalorieFinish | undefined {
  return workoutCalories.finishFor(workoutId, endedAtMs);
}

/** A discarded workout: its phone session, and any orphan, is thrown away. */
export function discardWorkoutCalories(workoutId: string): void {
  workoutCalories.discardFor(workoutId);
}

/** Discards a finish's stopped phone session that will not be saved. */
export function dropWorkoutCalories(calories: CalorieFinish | undefined): void {
  if (!calories) return;
  if (!calories.phoneTotals) {
    workoutCalories.settled(calories);
    return;
  }
  void calories.phoneTotals
    .then(() => Health.discardPhoneSession())
    .finally(() => workoutCalories.settled(calories));
}

/**
 * Starts tracking a workout's calories, and launches the Watch's session (in
 * place of `startWatchSession`). Idempotent for the workout already tracked,
 * so a screen remount neither starts a second phone session nor loses state.
 *
 * The phone's own session needs Health writable by the same three checks as
 * `endWatchForPhoneFinish`'s `phoneWillWrite`: whenever a phone session
 * exists, a Watch that cannot answer at the finish is queued a discard, never
 * a stop. Unreadable settings count as not connected (estimate only).
 */
export async function beginWorkoutCalories(workoutId: string, startedAtMs: number): Promise<void> {
  // At once, before any await: a finish or discard meanwhile then closes it,
  // and the begin below starts nothing for a workout that is over.
  workoutCalories.claim(workoutId);
  const watchLaunch = startWatchSession().catch(() => 'failed' as const);
  if (!calorieFeedsOn) {
    calorieFeedsOn = true;
    onWatchMetrics((m) => workoutCalories.noteWatchMetrics(m));
    Health.addPhoneSessionListener((m) => workoutCalories.notePhoneMetrics(m));
  }
  let connected: string | null = null;
  let writePref: string | null = '0';
  let hrPref: string | null = '0';
  try {
    [connected, writePref, hrPref] = await Promise.all([
      SecureStore.getItemAsync(HEALTH_KEYS.connected),
      SecureStore.getItemAsync(HEALTH_KEYS.writeWorkouts),
      SecureStore.getItemAsync(HEALTH_KEYS.readHR),
    ]);
  } catch {
    connected = null;
  }
  const bodyweightKg = await getBodyweightKg().catch(() => null);
  const owner = isOwnerActive();
  const ios = Platform.OS === 'ios';
  const env: SourceEnv = {
    platform: ios ? 'ios' : Platform.OS === 'android' ? 'android' : 'other',
    iosMajor: ios ? parseIosMajor(Platform.Version) : null,
    phoneSessionSupported: Health.phoneSessionSupported(),
    owner,
    healthWritable:
      owner &&
      Health.isAvailable() &&
      connected === '1' &&
      prefOn(writePref) &&
      Health.canWriteWorkouts(),
    watchAppInstalled: ios && Health.isWatchAppInstalled(),
  };
  workoutCalories.begin({
    workoutId,
    startedAtMs,
    bodyweightKg,
    env,
    readHr: owner && connected === '1' && prefOn(hrPref),
    watchLaunch,
  });
}

/**
 * Ends the Watch session when the user finishes/discards. Harmless if none runs.
 * Pass `{ discard: true }` on a discard so the Watch drops its recording instead
 * of writing it to Apple Health.
 */
export function stopWatchSession(opts?: { discard?: boolean }): void {
  if (Health.isWatchAvailable()) Health.stopWatchWorkout(opts?.discard ?? false);
}

/**
 * Ends the Watch session for a finish started on the phone, and settles which
 * of the two writes the workout to Health, so that exactly one does (#167).
 *
 * A reachable Watch answers whether it is saving its recording; if it is, the
 * phone leaves the entry to it. One that cannot answer now is queued a
 * discard when the phone is going to write the entry itself, and a stop
 * otherwise (Health not connected here, writing off or not allowed, or
 * someone else's profile active), so its recording is the only entry.
 *
 * Call it where `stopWatchSession` was called, and hand the promise to
 * `syncFinishedWorkout`. Never rejects.
 */
export function endWatchForPhoneFinish(): Promise<WatchHandoff> {
  if (!Health.isWatchAvailable()) return Promise.resolve('none');
  return (async () => {
    let phoneWillWrite = false;
    try {
      if (isOwnerActive() && Health.isAvailable()) {
        const [connected, writePref] = await Promise.all([
          SecureStore.getItemAsync(HEALTH_KEYS.connected),
          SecureStore.getItemAsync(HEALTH_KEYS.writeWorkouts),
        ]);
        phoneWillWrite = connected === '1' && prefOn(writePref) && Health.canWriteWorkouts();
      }
    } catch {
      // Unreadable: the Watch keeps its recording, as it always did.
    }
    return Health.endWatchWorkout(phoneFinishFallback(phoneWillWrite));
  })();
}

/**
 * Push the latest workout state to the Watch companion (no-op if unavailable).
 *
 * The accent rides along on every push rather than through a channel of its
 * own: the Watch caches it, so one field here keeps the wrist in step without
 * any extra plumbing.
 */
export function pushWatchState(state: Record<string, unknown>): void {
  if (!Health.isWatchAvailable()) return;
  // While someone else's profile is active the Watch shows only "off for
  // ‹First›" (#117), whatever the caller meant to send.
  const sent = isOwnerActive() ? state : buildOffWatchState(profileNameLabel(activeProfile().name));
  Health.updateWatchState({ themeId: currentThemeId, ...sent });
}

/**
 * Sends the Watch its Start screen: the routine list to start from. Unless a
 * workout is running, whose screen owns the Watch state; pushing a Start
 * screen over a running session would throw the wrist back to the routine
 * list mid-workout. While someone else's profile is active it sends the off
 * state instead (`pushWatchState`). Never throws; with no data to answer
 * with, the Watch keeps what it had.
 */
export async function pushStartWatchState(): Promise<void> {
  if (!isOwnerActive()) {
    pushWatchState(buildOffWatchState(profileNameLabel(activeProfile().name)));
    return;
  }
  try {
    const [active] = await listWorkouts({ status: 'active', limit: 1 });
    if (active) return;
    const dash = await getDashboard();
    pushWatchState({
      screen: 'start',
      routines: dash.routines.map((r) => ({
        id: r.id,
        name: r.name,
        initials: r.initials,
        exerciseCount: r.exercise_count,
      })),
    });
  } catch {
    // No data to answer with; the Watch keeps what it had.
  }
}

// A switch to someone else's profile turns the Watch off; one back to the
// owner gives it today's Start screen again, routines and all (#117). The
// switch is refused while a workout runs, so there is no session to override.
onProfileSwitch(() => {
  void pushStartWatchState();
});

/** Mirrors the phone's accent onto pushes; set once at startup. */
let currentThemeId = 'ember';
export function setWatchThemeId(id: string): void {
  currentThemeId = id;
}

/**
 * Watch actions that arrived before JS was listening — the cold-launch window,
 * where WCSession can deliver a queued finish while the bundle is still loading.
 * Drained once from the root layout. Empty when Health is unavailable.
 *
 * The Watch's "saved" confirmation is buffered there as well and is recorded
 * here, since nothing else would hear it. `heardAt` is the instant a finish
 * among `actions` must pass to `syncFinishedWorkout` as its beginning, for that
 * confirmation to count as its own (see `noteDrained` in watchSave.ts).
 */
export async function consumeWatchActions(): Promise<{
  actions: Health.WatchAction[];
  heardAt: number;
}> {
  // Taken before the drain, which is what turns live delivery on: anything
  // that arrives live from here on is stamped later than this.
  const heardAt = Date.now();
  if (!Health.isWatchAvailable()) return { actions: [], heardAt };
  // Listening first, for the same reason: a confirmation sent live the moment
  // the drain returns must find a listener.
  ensureWatchSaveListener();
  const drained = await Health.consumeWatchActions();
  // Drained either way: draining is what turns live delivery on, and the
  // owner may be switched back to. But what was queued is the owner's
  // Watch's, and is dropped while someone else's profile is active (#117).
  // The switch refuses while a workout runs, so no owner finish is lost.
  const actions = isOwnerActive() ? drained : [];
  watchSaves.noteDrained(actions, heardAt);
  for (const a of actions) noteLateWatchSave(a, heardAt);
  // A Wear OS watch's numbers for a session that ended with the app closed.
  for (const a of actions) noteWearSession(a);
  return { actions, heardAt };
}

/**
 * Pulls waist and body fat from Health into the measurement history.
 *
 * Only when the user connected Health and left body reading on — the same
 * intent/receipt rule the rest of this module follows. Upserts by the sample's
 * uuid, so running it repeatedly converges rather than accumulating.
 */
export async function syncBodyMeasurementsFromHealth(): Promise<number> {
  // The owner's measurements are not anyone else's (#117).
  if (!isOwnerActive()) return 0;
  try {
    if (!Health.isAvailable()) return 0;
    const connected = await SecureStore.getItemAsync(HEALTH_KEYS.connected);
    if (connected !== '1') return 0;

    const found = await Health.readBodyMeasurements();
    const entries = Object.entries(found);
    if (entries.length === 0) return 0;

    const { upsertHealthMeasurement } = await import('../data/measurementsRepo');
    for (const [metric, r] of entries) {
      if (metric !== 'waist' && metric !== 'bodyFat') continue;
      await upsertHealthMeasurement(metric, r.value, Math.round(r.measuredAt), r.uuid, deviceDb);
    }
    // A value arriving IS the receipt — the Health screen shows when data last
    // actually came back rather than a permission the system will not disclose.
    await recordReadReceipt('readBody', `${entries.length} reading${entries.length === 1 ? '' : 's'}`);
    return entries.length;
  } catch {
    return 0;
  }
}

/**
 * Subscribe to control taps from the Watch.
 *
 * While someone else's profile is active only `requestState` comes through,
 * to be answered with the off state (#117): a stale tap must not log a set
 * in, or finish, a client's workout.
 */
export function onWatchAction(fn: (a: Health.WatchAction) => void): () => void {
  const sub = Health.addWatchActionListener((a) => {
    if (!isOwnerActive() && a.action !== 'requestState') return;
    fn(a);
  });
  return () => sub.remove();
}

/** Subscribe to live HR/energy streamed from the Watch. */
export function onWatchMetrics(fn: (m: { bpm: number; cal: number }) => void): () => void {
  // The owner's heart rate, not anyone else's (#117).
  const sub = Health.addWatchMetricsListener((m) => {
    if (isOwnerActive()) fn(m);
  });
  return () => sub.remove();
}

/**
 * Subscribes to live heart rate for the header chip, but only when the user has
 * connected Health and left HR reading on. Silent (no callback) unless an Apple
 * Watch is feeding HealthKit. Returns an unsubscribe; a no-op when not eligible.
 */
export function subscribeLiveHeartRate(onBpm: (bpm: number) => void): () => void {
  // The owner's heart rate, not anyone else's (#117).
  if (!isOwnerActive()) return () => {};
  if (!Health.isAvailable()) return () => {};
  let stop: (() => void) | null = null;
  let cancelled = false;
  // Stamp a read-receipt on the first live sample only — the screen wants "last
  // received", not a write per beat hammering SecureStore.
  let receiptStamped = false;

  void (async () => {
    const [connected, hrPref] = await Promise.all([
      SecureStore.getItemAsync(HEALTH_KEYS.connected),
      SecureStore.getItemAsync(HEALTH_KEYS.readHR),
    ]);
    if (cancelled || connected !== '1' || !prefOn(hrPref)) return;
    stop = Health.onHeartRate((bpm) => {
      if (!receiptStamped && bpm >= HR_MIN && bpm <= HR_MAX) {
        receiptStamped = true;
        void recordReadReceipt('readHR', `${Math.round(bpm)} bpm`);
      }
      onBpm(bpm);
    });
  })();

  return () => {
    cancelled = true;
    stop?.();
  };
}
