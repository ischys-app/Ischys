/**
 * Which active-calorie value a workout shows live, saves to Health and stores.
 * Pure; the per-workout state lives in lib/calorieTracker.ts.
 *
 * Live: the iPhone workout session's builder total when heart rate is live (a
 * sample within HR_LIVE_MS) and the total is plausible (≥ PLAUSIBLE_SHARE of
 * the bodyweight estimate; with no bodyweight, any value > 0). Once on the
 * builder it stays there while HR is live, so the number does not flicker
 * between the two; it falls back to the estimate after HR is gone > 2 min.
 */
import { estimateActiveKcal } from './calorieEstimate.ts';

export const HR_LIVE_MS = 120_000;
export const PLAUSIBLE_SHARE = 0.5;

export type SelectionState = { onBuilder: boolean };
export const INITIAL_SELECTION: SelectionState = { onBuilder: false };

/** `kcal` null means no value at all (never shown as 0); `estimated` is then false. */
export type CalorieReading = { kcal: number | null; estimated: boolean };

export type SelectionInput = {
  nowMs: number;
  activeMs: number;
  bodyweightKg: number | null;
  /** Live builder total (phone session), null when none. */
  builderKcal: number | null;
  /** End time of the latest HR sample the session saw. */
  lastHrAtMs: number | null;
};

export function selectCalories(
  state: SelectionState,
  input: SelectionInput,
): { reading: CalorieReading; state: SelectionState } {
  const estimate = estimateActiveKcal(input.bodyweightKg, input.activeMs);
  const hrLive = input.lastHrAtMs != null && input.nowMs - input.lastHrAtMs <= HR_LIVE_MS;
  const b = input.builderKcal != null && Number.isFinite(input.builderKcal) ? input.builderKcal : 0;
  const onBuilder = state.onBuilder
    ? hrLive
    : hrLive && b > 0 && (estimate == null || b >= PLAUSIBLE_SHARE * estimate);
  const reading: CalorieReading = onBuilder
    ? { kcal: Math.floor(b), estimated: false }
    : estimate != null
      ? { kcal: Math.floor(estimate), estimated: true }
      : { kcal: null, estimated: false };
  return { reading, state: { onBuilder } };
}

/**
 * The energy the phone writes with its own Health entry: energy the Watch
 * measured for the window wins, then the finish reading, else 0 (no sample).
 */
export function healthEnergy(
  measuredKcal: number | null,
  finish: CalorieReading | null,
): { kcal: number; estimated: boolean } {
  if (measuredKcal != null && measuredKcal > 0) return { kcal: measuredKcal, estimated: false };
  if (finish?.kcal != null) return { kcal: finish.kcal, estimated: finish.estimated };
  return { kcal: 0, estimated: false };
}

/**
 * The value to store over the one finishWorkout saved, or null to keep it.
 * A Watch total replaces anything; a measured phone reading takes the session's
 * final builder total; an estimate stays as it was.
 */
export function storedCalories(input: {
  finish: CalorieReading | null;
  watchKcal: number | null;
  phoneFinalKcal: number | null;
}): { kcal: number; estimated: boolean } | null {
  if (input.watchKcal != null && input.watchKcal > 0) return { kcal: input.watchKcal, estimated: false };
  const { finish, phoneFinalKcal } = input;
  if (finish?.kcal != null && !finish.estimated && phoneFinalKcal != null && phoneFinalKcal > 0) {
    return { kcal: phoneFinalKcal, estimated: false };
  }
  return null;
}
