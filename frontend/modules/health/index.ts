import { requireOptionalNativeModule } from 'expo-modules-core';

import * as WearLink from '../wear-link';
import type {
  PhoneSessionMetrics,
  PhoneSessionStart,
  PhoneSessionTotals,
} from '../../src/lib/calorieTracker';
import type { OwnRemovalStatus } from '../../src/lib/lateWatchSave';
import type { EntryLookup } from '../../src/lib/phoneSessionFinish';
import type { WatchHandoff } from '../../src/lib/watchFinish';

/** Aggregates over a workout's window. A field is null when no Watch recorded it. */
export type WorkoutMetrics = {
  avgHr: number | null;
  maxHr: number | null;
  energyKcal: number | null;
};

/** Which half of Ischys wrote an entry: the phone app, or the Watch's session. */
export type WorkoutWriter = 'phone' | 'watch';

/** Ischys's strength workout in Health over a window. Times are epoch ms. */
export type FoundWorkout = {
  uuid: string;
  startedAt: number;
  endedAt: number;
  energyKcal: number;
  writer: WorkoutWriter;
  /** The bundle id (iOS) or package (Android) Health names as the entry's source. */
  bundleId: string;
};

/** Whether Health can be used here; see `availability`. */
export type HealthAvailability = 'available' | 'needsProvider' | 'unavailable';

/**
 * What the user has allowed in Health Connect, one flag per thing Ischys asks
 * for. Android only: HealthKit never says what it lets an app read.
 */
export type HealthPermissions = {
  writeWorkouts: boolean;
  writeEnergy: boolean;
  readHeartRate: boolean;
  readEnergy: boolean;
  readWeight: boolean;
  readBodyFat: boolean;
};

export type ReplaceWorkoutResult =
  | { status: 'replaced'; uuid: string }
  /** Health answered, and has no entry with that UUID any more. */
  | { status: 'missing' }
  /** Not an entry the phone wrote (a Watch recording). Nothing was done to it. */
  | { status: 'notOurs' }
  /** The system does not let Ischys write workouts. */
  | { status: 'denied' }
  /** Nothing changed; includes Health not answering (a locked phone). */
  | { status: 'failed' }
  /** No Health here, or a native module that predates replacing. */
  | { status: 'unavailable' };

type HealthNativeModule = {
  isAvailable(): boolean;
  /** Android only, as are the three after `requestAuthorization`. */
  availability?(): string;
  requestAuthorization(): Promise<boolean>;
  getPermissions?(): Promise<Record<string, unknown> | null>;
  openSettings?(): boolean;
  openProviderListing?(): boolean;
  /** `startedAt`/`endedAt` are epoch ms; `energyKcal` 0 to attach no energy. */
  /** `estimated`: the energy is the bodyweight estimate (flagged in HealthKit). */
  /** Resolves the saved HKWorkout's UUID. (A module from before #90: a boolean.) */
  saveWorkout(
    startedAt: number,
    endedAt: number,
    energyKcal: number,
    estimated: boolean,
  ): Promise<string | boolean | null>;
  hasWorkout(startedAt: number, endedAt: number): Promise<boolean>;
  findWorkout?(startedAt: number, endedAt: number): Promise<Record<string, unknown> | null>;
  lookupWorkout?(startedAt: number, endedAt: number): Promise<Record<string, unknown>>;
  canWriteWorkouts?(): boolean;
  replaceWorkout?(uuid: string, startedAt: number, endedAt: number): Promise<Record<string, unknown>>;
  removeIfWatchRecorded?(uuid: string, excluding: string[]): Promise<Record<string, unknown>>;
  phoneWorkoutEntries?(sinceMs: number): Promise<string[] | null>;
  removeOwnWorkout?(uuid: string): Promise<Record<string, unknown>>;
  shouldRequestAuthorization?(): Promise<boolean>;
  isWatchAppInstalled?(): boolean;
  readWorkoutMetrics(startedAt: number, endedAt: number): Promise<WorkoutMetrics>;
  readBodyMass(): Promise<number | null>;
  startHeartRateUpdates(): void;
  stopHeartRateUpdates(): void;
  startWatchWorkout(): void;
  launchWatchWorkout?(): Promise<boolean>;
  phoneSessionSupported?(): boolean;
  startPhoneSession?(startedAtMs: number): Promise<string>;
  stopPhoneSession?(endedAtMs: number): Promise<Record<string, unknown> | null>;
  savePhoneSession?(topUpKcal: number, estimated: boolean): Promise<string | null>;
  discardPhoneSession?(): Promise<void>;
  stopWatchWorkout(discard: boolean): void;
  endWatchWorkout?(fallbackDiscard: boolean): Promise<string>;
  updateWatchState(state: Record<string, unknown>): void;
  consumeWatchActions?(): Promise<Record<string, unknown>[]>;
  readBodyMeasurements?(): Promise<Record<string, { value: number; measuredAt: number; uuid: string }>>;
  addListener(
    event: 'onHeartRate' | 'onWatchMetrics' | 'onWatchAction' | 'onPhoneSessionMetrics',
    listener: (e: any) => void,
  ): { remove(): void };
};

const native = requireOptionalNativeModule<HealthNativeModule>('Health');

/**
 * Whether Health is usable right now: HealthKit on iOS, Health Connect on
 * Android. Every call is a no-op where it is not.
 */
export const isAvailable = (): boolean => !!native && native.isAvailable();

/**
 * `isAvailable` with the one case worth telling apart: an Android phone from
 * before Health Connect was built in (Android 13 and earlier), where it is an
 * app the user has yet to install or update. iOS is never `needsProvider`.
 */
export const availability = (): HealthAvailability => {
  if (!native) return 'unavailable';
  try {
    if (typeof native.availability === 'function') {
      const answer = native.availability();
      return answer === 'available' || answer === 'needsProvider' ? answer : 'unavailable';
    }
    return native.isAvailable() ? 'available' : 'unavailable';
  } catch {
    return 'unavailable';
  }
};

/** Opens Health Connect's store listing, to install or update it. Android only. */
export const openProviderListing = (): boolean => {
  try {
    return native?.openProviderListing?.() ?? false;
  } catch {
    return false;
  }
};

/**
 * Opens Health Connect, where the user can change what Ischys may read and
 * write. Android only; false when nothing opened, which is always the answer
 * on iOS.
 */
export const openSettings = (): boolean => {
  try {
    return native?.openSettings?.() ?? false;
  } catch {
    return false;
  }
};

/**
 * What the user has allowed in Health Connect. Null on iOS, and on Android
 * when Health Connect is not there or did not answer.
 */
export const getPermissions = async (): Promise<HealthPermissions | null> => {
  if (!native || typeof native.getPermissions !== 'function') return null;
  try {
    const p = await native.getPermissions();
    if (!p) return null;
    return {
      writeWorkouts: p.writeWorkouts === true,
      writeEnergy: p.writeEnergy === true,
      readHeartRate: p.readHeartRate === true,
      readEnergy: p.readEnergy === true,
      readWeight: p.readWeight === true,
      readBodyFat: p.readBodyFat === true,
    };
  } catch {
    return null;
  }
};

/**
 * Prompts for Health access (write workouts + energy, read heart rate, energy
 * and body readings).
 *
 * iOS: resolves once the user has answered — true does not guarantee write
 * access, and HealthKit never discloses read grants. A denied save just no-ops.
 *
 * Android: resolves true only when at least one permission is granted, and
 * `getPermissions` says which. After two refusals Android stops showing the
 * screen and this resolves straight away.
 */
export const requestAuthorization = async (): Promise<boolean> =>
  native ? native.requestAuthorization() : false;

/**
 * Saves a finished workout to Apple Health as a strength-training HKWorkout,
 * attaching `energyKcal` (pass 0 for none): what a Watch measured, or the
 * bodyweight estimate with `estimated` true, which HealthKit then carries as
 * `ischys_estimated` (Health Connect has no such metadata; Android ignores it).
 * `saved` is false when Health is unavailable or the range is bad.
 *
 * `uuid` is the new entry's, kept so an edit to the workout's time can find it
 * again. Null with `saved` true only on a native module from before #90, which
 * reported the save as a bare boolean.
 */
export const saveWorkout = async (
  startedAt: number,
  endedAt: number,
  energyKcal = 0,
  estimated = false,
): Promise<{ saved: boolean; uuid: string | null }> => {
  if (!native) return { saved: false, uuid: null };
  const result = await native.saveWorkout(startedAt, endedAt, energyKcal, estimated);
  if (typeof result === 'string' && result.length > 0) return { saved: true, uuid: result };
  return { saved: result === true, uuid: null };
};

/**
 * Whether Ischys — the phone app or its Watch companion — has already written a
 * strength HKWorkout covering this window. The phone checks before writing a
 * workout the Watch may have saved without its confirmation arriving in time.
 *
 * False on an older native module that lacks the query, which just restores the
 * previous behaviour: write and risk the duplicate rather than lose the workout.
 */
export const hasWorkout = async (startedAt: number, endedAt: number): Promise<boolean> => {
  if (!native || typeof native.hasWorkout !== 'function') return false;
  try {
    return await native.hasWorkout(startedAt, endedAt);
  } catch {
    return false;
  }
};

/**
 * Ischys's own strength HKWorkout covering this window — by the same rules as
 * `hasWorkout` — with its UUID and which half of Ischys wrote it. When both did,
 * the Watch's recording is the one returned.
 *
 * Null when there is none, when workout-read access was refused (HealthKit
 * reports that as no data), and on an older native module.
 */
export const findWorkout = async (
  startedAt: number,
  endedAt: number,
): Promise<FoundWorkout | null> => {
  if (!native || typeof native.findWorkout !== 'function') return null;
  try {
    return toFoundWorkout(await native.findWorkout(startedAt, endedAt));
  } catch {
    return null;
  }
};

const toFoundWorkout = (found: Record<string, unknown> | null | undefined): FoundWorkout | null => {
  if (!found || typeof found.uuid !== 'string') return null;
  if (found.writer !== 'phone' && found.writer !== 'watch') return null;
  return {
    uuid: found.uuid,
    startedAt: Number(found.startedAt),
    endedAt: Number(found.endedAt),
    energyKcal: Number(found.energyKcal) || 0,
    writer: found.writer,
    bundleId: typeof found.bundleId === 'string' ? found.bundleId : '',
  };
};

/**
 * `findWorkout`, telling "none" from "could not ask" (`failed`: HealthKit
 * refuses queries while the phone is locked). For the one place where reading
 * an error as "none" could write a second entry: after a phone session's save
 * gave no workout (phoneSessionFinish.ts). An older native module answers as
 * `findWorkout` does.
 */
export const lookupWorkout = async (
  startedAt: number,
  endedAt: number,
): Promise<EntryLookup<FoundWorkout>> => {
  if (!native) return { status: 'failed' };
  try {
    if (typeof native.lookupWorkout !== 'function') {
      const found = await findWorkout(startedAt, endedAt);
      return found ? { status: 'found', found } : { status: 'none' };
    }
    const r = await native.lookupWorkout(startedAt, endedAt);
    if (r?.status === 'none') return { status: 'none' };
    const found = r?.status === 'found' ? toFoundWorkout(r) : null;
    return found ? { status: 'found', found } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
};

/**
 * Whether the system lets Ischys write workouts. Unlike read access, HealthKit
 * discloses this one, so false is a real "no" — and also the answer on an older
 * native module, which could not replace an entry anyway. On Android it is the
 * grant as last seen, refreshed whenever the app comes to the foreground.
 */
export const canWriteWorkouts = (): boolean => {
  if (!native || typeof native.canWriteWorkouts !== 'function') return false;
  try {
    return native.canWriteWorkouts();
  } catch {
    return false;
  }
};

/**
 * Moves an entry the PHONE wrote to a new start and end: HealthKit entries
 * cannot be edited, so it is deleted by UUID and saved again over the new
 * window, keeping its energy. An entry the Watch recorded is never touched —
 * that comes back as `notOurs`.
 *
 * Never throws: every way it can go wrong is a status.
 */
export const replaceWorkout = async (
  uuid: string,
  startedAt: number,
  endedAt: number,
): Promise<ReplaceWorkoutResult> => {
  if (!native || typeof native.replaceWorkout !== 'function') return { status: 'unavailable' };
  try {
    const result = await native.replaceWorkout(uuid, startedAt, endedAt);
    switch (result?.status) {
      case 'replaced':
        return typeof result.uuid === 'string'
          ? { status: 'replaced', uuid: result.uuid }
          : { status: 'failed' };
      case 'missing':
      case 'notOurs':
      case 'denied':
      case 'unavailable':
        return { status: result.status };
      default:
        return { status: 'failed' };
    }
  } catch {
    return { status: 'failed' };
  }
};

/**
 * True when the phone app has Health types it has never asked the user about,
 * so `requestAuthorization` would show the sheet (for those types only). False
 * when everything has been asked about, on error, on an older native module,
 * and off iOS.
 */
export const shouldRequestAuthorization = async (): Promise<boolean> => {
  if (!native || typeof native.shouldRequestAuthorization !== 'function') return false;
  try {
    return (await native.shouldRequestAuthorization()) === true;
  } catch {
    return false;
  }
};

/**
 * UUIDs of the strength workouts the PHONE wrote to Health that start at or
 * after `since` (epoch ms). Null when Health could not answer (a locked phone),
 * on an older native module, and off iOS.
 */
export const phoneWorkoutEntries = async (since: number): Promise<string[] | null> => {
  if (!native || typeof native.phoneWorkoutEntries !== 'function') return null;
  try {
    const uuids = await native.phoneWorkoutEntries(since);
    return Array.isArray(uuids) ? uuids.filter((u): u is string => typeof u === 'string') : null;
  } catch {
    return null;
  }
};

/** What `removeIfWatchRecorded` did. */
export type DuplicateResult =
  | { status: 'removed'; uuid: string }
  | { status: 'kept'; uuid?: string }
  | { status: 'missing' | 'notOurs' | 'failed' | 'unavailable' };

/**
 * Deletes an entry the PHONE wrote when the Watch's recording of the same
 * session has since reached Health, so the session is not listed twice
 * (#167). A recording in `excluding` is another workout's and never counts.
 * The recording itself is never touched. iOS only: anywhere else, or
 * on an older native module, it is `unavailable`.
 *
 * Never throws: every way it can go wrong is a status.
 */
export const removeIfWatchRecorded = async (
  uuid: string,
  excluding: string[] = [],
): Promise<DuplicateResult> => {
  if (!native || typeof native.removeIfWatchRecorded !== 'function') {
    return { status: 'unavailable' };
  }
  try {
    const result = await native.removeIfWatchRecorded(uuid, excluding);
    switch (result?.status) {
      case 'removed':
        return typeof result.uuid === 'string'
          ? { status: 'removed', uuid: result.uuid }
          : { status: 'failed' };
      case 'kept':
        return typeof result.uuid === 'string'
          ? { status: 'kept', uuid: result.uuid }
          : { status: 'kept' };
      case 'missing':
      case 'notOurs':
      case 'unavailable':
        return { status: result.status };
      default:
        return { status: 'failed' };
    }
  } catch {
    return { status: 'failed' };
  }
};

/**
 * Deletes the entry the PHONE wrote, `uuid`, once the Watch has said it saved
 * its own recording of the same workout (#167; src/lib/lateWatchSave.ts).
 * Needs write access only. An entry the Watch wrote is never touched
 * (`notOurs`). iOS only: anywhere else, or on an older native module, it is
 * `unavailable`. Never throws.
 */
export const removeOwnWorkout = async (uuid: string): Promise<OwnRemovalStatus> => {
  if (!native || typeof native.removeOwnWorkout !== 'function') return 'unavailable';
  try {
    const status = (await native.removeOwnWorkout(uuid))?.status;
    return status === 'removed' ||
      status === 'missing' ||
      status === 'notOurs' ||
      status === 'unavailable'
      ? status
      : 'failed';
  } catch {
    return 'failed';
  }
};

/** Avg/max HR and energy a Watch recorded for [startedAt, endedAt]. */
export const readWorkoutMetrics = async (
  startedAt: number,
  endedAt: number,
): Promise<WorkoutMetrics> =>
  native
    ? native.readWorkoutMetrics(startedAt, endedAt)
    : { avgHr: null, maxHr: null, energyKcal: null };

/**
 * The user's most recent bodyweight from Apple Health, in kilograms, or null if
 * none is recorded / read access was refused / the native module predates this.
 * Null on an older native module rather than throwing, so a stale build degrades
 * to "no reading" instead of crashing the settings screen.
 */
export const readBodyMass = async (): Promise<number | null> => {
  if (!native || typeof native.readBodyMass !== 'function') return null;
  try {
    return await native.readBodyMass();
  } catch {
    return null;
  }
};

/**
 * Streams live heart rate from a recording Apple Watch. The listener fires only
 * while a Watch workout is feeding HealthKit; with no Watch it never fires, so
 * the caller shows nothing rather than a stale or invented number. Returns an
 * unsubscribe that also stops the underlying query.
 */
export const onHeartRate = (listener: (bpm: number) => void): (() => void) => {
  if (!native) return () => {};
  const sub = native.addListener('onHeartRate', (e) => listener(e.bpm));
  native.startHeartRateUpdates();
  return () => {
    native.stopHeartRateUpdates();
    sub.remove();
  };
};

// --- the Watch companion ------------------------------------------------------
//
// One set of calls for both kinds of watch. On iOS they go to this module's own
// native half, which talks to the Apple Watch over WatchConnectivity. On
// Android they go to `modules/wear-link`, which talks to the Wear OS app over
// the Wearable Data Layer. The state pushed and the actions that come back are
// the same either way.

/**
 * Whether there is a watch link on this device at all: HealthKit on iOS, the
 * Data Layer (Google Play services) on Android. Says nothing about a watch
 * being paired — with none, every call below quietly does nothing. Not the
 * same question as `isAvailable`: on Android the link needs no Health Connect.
 */
/**
 * Whether the Ischys Watch app is installed on a paired Apple Watch (#167).
 * False off iOS and on an older native module.
 */
export const isWatchAppInstalled = (): boolean => {
  if (!native || typeof native.isWatchAppInstalled !== 'function') return false;
  try {
    return native.isWatchAppInstalled() === true;
  } catch {
    return false;
  }
};

export const isWatchAvailable = (): boolean =>
  WearLink.handlesWatch ? WearLink.isAvailable() : isAvailable();

/**
 * Whether the watch measures only once the user has connected the health
 * store. True on iOS, where the Watch's heart rate arrives through HealthKit;
 * false on Android, where the watch app streams it over its own link.
 */
export const watchNeedsHealth = (): boolean => !WearLink.handlesWatch;

/**
 * Launches the Ischys Watch app and starts its workout session, so the Watch
 * measures without the user opening anything. A no-op with no paired Watch — the
 * live-HR read path still works if they start a session another way.
 */
export const startWatchWorkout = (): void =>
  WearLink.handlesWatch ? WearLink.startWorkout() : native?.startWatchWorkout();

/**
 * `startWatchWorkout`, answering whether the Watch app was launched. False when
 * the launch failed (Watch out of reach or left at home), so the phone can
 * start its own session at once instead of waiting 30 s. On Wear (which has no
 * launch answer) and on an older native module, true after the plain start:
 * the 30 s wait then decides.
 */
export const launchWatchWorkout = async (): Promise<boolean> => {
  try {
    if (WearLink.handlesWatch) {
      WearLink.startWorkout();
      return true;
    }
    if (typeof native?.launchWatchWorkout === 'function') return (await native.launchWatchWorkout()) === true;
    native?.startWatchWorkout();
    return true;
  } catch {
    return false;
  }
};

export type { PhoneSessionMetrics, PhoneSessionStart, PhoneSessionTotals };

const PHONE_SESSION_STARTS: readonly PhoneSessionStart[] = ['started', 'recovered', 'running', 'failed', 'unsupported'];

const finiteOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// The session calls run one at a time, in the order made: a discard of one
// workout's session and the start of the next must not interleave natively.
let phoneSessionTurn: Promise<unknown> = Promise.resolve();
const inPhoneSessionTurn = <T>(job: () => Promise<T>): Promise<T> => {
  const run = phoneSessionTurn.then(job, job);
  phoneSessionTurn = run.catch(() => {});
  return run;
};

/**
 * Whether this iPhone can run its own workout session for calories and live
 * heart rate (iOS 26+). False off iOS and on an older native module.
 */
export const phoneSessionSupported = (): boolean => {
  if (!native || typeof native.phoneSessionSupported !== 'function') return false;
  try {
    return native.phoneSessionSupported() === true;
  } catch {
    return false;
  }
};

/** Starts the iPhone's own workout session (see lib/calorieTracker.ts). Never rejects. */
export const startPhoneSession = async (startedAtMs: number): Promise<PhoneSessionStart> => {
  const start = native?.startPhoneSession;
  if (!native || typeof start !== 'function') return 'unsupported';
  try {
    const r = await inPhoneSessionTurn(() => start.call(native, startedAtMs));
    return (PHONE_SESSION_STARTS as readonly string[]).includes(r) ? (r as PhoneSessionStart) : 'failed';
  } catch {
    return 'failed';
  }
};

/**
 * Stops the session at `endedAtMs` (activity and collection; nothing more is
 * written) and resolves its totals; null when none was running. Never rejects.
 */
export const stopPhoneSession = async (endedAtMs: number): Promise<PhoneSessionTotals | null> => {
  const stop = native?.stopPhoneSession;
  if (!native || typeof stop !== 'function') return null;
  try {
    const t = await inPhoneSessionTurn(() => stop.call(native, endedAtMs));
    if (!t) return null;
    return {
      kcal: Math.max(0, finiteOrNull(t.kcal) ?? 0),
      avgHr: finiteOrNull(t.avgHr),
      maxHr: finiteOrNull(t.maxHr),
      lastHrAtMs: finiteOrNull(t.lastHrAtMs),
    };
  } catch {
    return null;
  }
};

/**
 * Saves the stopped session's workout to Health, first adding `topUpKcal` of
 * estimate energy flagged `ischys_estimated` (and the flag on the workout when
 * `estimated`); its UUID, or null when nothing was saved (finishWorkout's nil
 * workout + nil error included: the caller looks in Health before writing its
 * own). Never rejects.
 */
export const savePhoneSession = async (topUpKcal: number, estimated: boolean): Promise<string | null> => {
  const save = native?.savePhoneSession;
  if (!native || typeof save !== 'function') return null;
  try {
    const uuid = await inPhoneSessionTurn(() =>
      save.call(native, Math.max(0, Number.isFinite(topUpKcal) ? topUpKcal : 0), estimated),
    );
    return typeof uuid === 'string' && uuid.length > 0 ? uuid : null;
  } catch {
    return null;
  }
};

/** Throws the session away, and any orphan left by an earlier launch. Never rejects. */
export const discardPhoneSession = async (): Promise<void> => {
  const discard = native?.discardPhoneSession;
  if (!native || typeof discard !== 'function') return;
  try {
    await inPhoneSessionTurn(() => discard.call(native));
  } catch {
    // Nothing to do: a session that could not be discarded was never saved.
  }
};

/** Subscribe to the phone session's live energy and heart rate. */
export const addPhoneSessionListener = (fn: (m: PhoneSessionMetrics) => void): { remove(): void } => {
  if (!native) return { remove: () => {} };
  try {
    return subscribePhoneSession(fn);
  } catch {
    return { remove: () => {} };
  }
};

const subscribePhoneSession = (fn: (m: PhoneSessionMetrics) => void): { remove(): void } => {
  if (!native) return { remove: () => {} };
  return native.addListener('onPhoneSessionMetrics', (e: Record<string, unknown> | null) => {
    if (!e) return;
    if (e.failed === true) {
      fn({ kcal: 0, bpm: null, hrAtMs: null, failed: true });
      return;
    }
    fn({
      kcal: Math.max(0, finiteOrNull(e.kcal) ?? 0),
      bpm: finiteOrNull(e.bpm),
      hrAtMs: finiteOrNull(e.hrAtMs),
    });
  });
};

/**
 * Ends the Watch session (WatchConnectivity). Harmless if none is running.
 * `discard: true` tells the Watch to throw its recording away instead of saving
 * it to Health — used when the user discards the workout on the phone.
 */
export const stopWatchWorkout = (discard = false): void =>
  WearLink.handlesWatch ? WearLink.stopWorkout(discard) : native?.stopWatchWorkout(discard);

/**
 * Ends the Watch session for a finish started on the phone, and says which of
 * the two writes the workout to Health (#167; `WatchHandoff` in
 * src/lib/watchFinish.ts). `fallback`: what a Watch that cannot answer now is
 * queued, a discard (the phone writes) or a stop (it saves).
 *
 * A Wear OS watch saves nothing itself, so there it is told to stop and the
 * answer is "none". So is it with no native module. An older native module
 * without the call gets the plain stop, and "watchSaves", which keeps the
 * old wait-then-write behaviour.
 */
export const endWatchWorkout = async (fallback: 'stop' | 'discard'): Promise<WatchHandoff> => {
  if (WearLink.handlesWatch) {
    WearLink.stopWorkout(false);
    return 'none';
  }
  if (!native) return 'none';
  if (typeof native.endWatchWorkout !== 'function') {
    native.stopWatchWorkout(false);
    return 'watchSaves';
  }
  try {
    const outcome = await native.endWatchWorkout(fallback === 'discard');
    return outcome === 'watchSaves' || outcome === 'noSession' || outcome === 'queued'
      ? outcome
      : 'none';
  } catch {
    return 'queued';
  }
};

/** A control the user tapped on the Watch. Applied by the phone (JS is source of truth). */
export type WatchAction =
  /**
   * `weight` is in `unit` — the unit the Watch was showing when the set was
   * logged, so the phone never has to guess. Absent from a Watch build that
   * predates the field; the phone then falls back to the unit it last pushed.
   */
  | { action: 'logSet'; weight: string; reps: string; unit?: 'kg' | 'lb' }
  | { action: 'adjustRest'; seconds: number }
  | { action: 'skipRest' }
  /**
   * Finish. `finishId` is present when the Watch is keeping its session running
   * until the phone says how the finish went, and names the request that answer
   * must carry (see the handshake in src/lib/watchFinish.ts). Absent when the
   * Watch has already ended and saved: an older build, or a phone it could not
   * reach.
   */
  | { action: 'end'; finishId?: string }
  | { action: 'discard' }
  | { action: 'addSet' }
  /** `startedAt` (epoch ms): when a Wear OS watch was tapped. An Apple Watch sends none. */
  | { action: 'startEmpty'; startedAt?: number }
  | { action: 'startRoutine'; routineId: string; startedAt?: number }
  | { action: 'requestState' }
  /**
   * The Watch confirming it saved this session's HKWorkout (see healthSync).
   * `uuid` is that HKWorkout's; absent from a Watch build that predates #90.
   * `startedAt`/`endedAt` (epoch ms): when the recording ran, so a save heard
   * after the phone wrote its own entry can be matched to its workout (#167);
   * absent from older Watch builds.
   */
  | { action: 'workoutSaved'; uuid?: string; startedAt?: number; endedAt?: number }
  /**
   * The Watch saying a save it was meant to make did not happen (too short,
   * the end never confirmed, or HealthKit refused), so the phone writes the
   * workout itself without waiting any longer (#167). `sentAt` (epoch ms, the
   * Watch's clock): a copy queued after the live send failed can arrive much
   * later, and counts from then; absent from older Watch builds.
   */
  | { action: 'workoutSaveFailed'; sentAt?: number }
  /**
   * Wear OS only: what the Watch's session measured, sent once as it ends and
   * is kept (not on a discard). Takes the place of `workoutSaved` there — the
   * Watch has nowhere to save to, so it hands the numbers to the phone. Times
   * are epoch ms; a heart rate of 0 means none was read.
   */
  | {
      action: 'sessionMetrics';
      startedAt: number;
      endedAt: number;
      avgHr: number;
      maxHr: number;
      cal: number;
    };

/** The workout state pushed to the Watch. Mirrors PhoneState in the watch target. */
export type WatchState = Record<string, unknown>;

/** Push the latest workout state to the Watch (coalesced natively). */
export const updateWatchState = (state: WatchState): void =>
  WearLink.handlesWatch ? WearLink.updateState(state) : native?.updateWatchState(state);

/**
 * Drains Watch actions that arrived before any JS listener existed, and marks JS
 * as listening from here on. Only workout-ending actions and the Watch's
 * `workoutSaved` confirmation are ever buffered — see `consumeWatchActions` in
 * the native module for why.
 *
 * Empty on an older native build that lacks the function, which just restores the
 * previous behaviour (the pre-subscribe window drops the action).
 */
export const consumeWatchActions = async (): Promise<WatchAction[]> => {
  if (WearLink.handlesWatch) return (await WearLink.consumeActions()) as unknown as WatchAction[];
  return native?.consumeWatchActions
    ? ((await native.consumeWatchActions()) as unknown as WatchAction[])
    : [];
};

/**
 * Latest waist and body-fat readings from Health, each with the sample's uuid
 * so a re-read updates the same row instead of appending a duplicate. Body fat
 * only on Android: Health Connect has no waist measurement.
 *
 * Empty on an older native build, which simply means no Health-sourced
 * measurements — the manually logged ones are unaffected.
 */
export const readBodyMeasurements = async (): Promise<
  Record<string, { value: number; measuredAt: number; uuid: string }>
> => (native?.readBodyMeasurements ? native.readBodyMeasurements() : {});

/** Subscribe to Watch control taps. */
export const addWatchActionListener = (fn: (a: WatchAction) => void): { remove(): void } => {
  if (WearLink.handlesWatch) return WearLink.addActionListener(fn as (a: unknown) => void);
  return native
    ? native.addListener('onWatchAction', fn as (e: unknown) => void)
    : { remove: () => {} };
};

/** Subscribe to live HR/energy streamed from the Watch. */
export const addWatchMetricsListener = (
  fn: (m: { bpm: number; cal: number }) => void,
): { remove(): void } => {
  if (WearLink.handlesWatch) return WearLink.addMetricsListener(fn);
  return native
    ? native.addListener('onWatchMetrics', fn as (e: unknown) => void)
    : { remove: () => {} };
};
