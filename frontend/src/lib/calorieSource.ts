/**
 * Which source records a workout's active calories. Pure; re-evaluated by
 * lib/calorieTracker.ts as the workout goes on.
 *
 * - The Watch, once its metrics arrive (the existing path, unchanged).
 * - On iOS 26+, for the owner with Health writable: the iPhone's own workout
 *   session, at once when there is no Watch app, else after the Watch had
 *   WATCH_CONFIRM_TIMEOUT_MS to confirm (or its launch failed or was skipped).
 * - Everything else (another profile, Android, older iOS, Health off): the
 *   bodyweight estimate.
 */

export const WATCH_CONFIRM_TIMEOUT_MS = 30_000;
export const PHONE_SESSION_MIN_IOS = 26;

export type WatchLaunch = 'pending' | 'launched' | 'failed' | 'skipped';
export type CalorieSource = 'none' | 'watch' | 'awaitWatch' | 'phoneSession' | 'estimate';

export type SourceEnv = {
  platform: 'ios' | 'android' | 'other';
  /** Parsed from Platform.Version on iOS. */
  iosMajor: number | null;
  /** The native module has the call and says yes. */
  phoneSessionSupported: boolean;
  owner: boolean;
  /** connected && writeWorkouts pref && canWriteWorkouts() */
  healthWritable: boolean;
  /** iOS WCSession; false on Android. */
  watchAppInstalled: boolean;
};

export type SourceProgress = { watchMetricsSeen: boolean; watchLaunch: WatchLaunch; msSinceBegin: number };

export function calorieSource(active: boolean, env: SourceEnv, p: SourceProgress): CalorieSource {
  if (!active) return 'none';
  if (p.watchMetricsSeen) return 'watch';
  if (!env.owner) return 'estimate';
  if (env.platform !== 'ios') return 'estimate';
  if (env.iosMajor == null || env.iosMajor < PHONE_SESSION_MIN_IOS) return 'estimate';
  if (!env.phoneSessionSupported || !env.healthWritable) return 'estimate';
  if (
    env.watchAppInstalled &&
    (p.watchLaunch === 'pending' || p.watchLaunch === 'launched') &&
    p.msSinceBegin < WATCH_CONFIRM_TIMEOUT_MS
  ) {
    return 'awaitWatch';
  }
  return 'phoneSession';
}

export function parseIosMajor(version: string | number): number | null {
  const major = typeof version === 'number' ? Math.floor(version) : Number.parseInt(String(version), 10);
  return Number.isFinite(major) ? major : null;
}
