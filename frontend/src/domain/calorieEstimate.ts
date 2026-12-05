/**
 * Active-calorie estimate for a workout recorded without a heart-rate sensor.
 *
 * kcal = (MET − 1) × bodyweightKg × activeHours, with MET 3.5 for resistance
 * training (Compendium of Physical Activities 2024, code 02054). The resting
 * MET is subtracted (1 kcal/kg/h) so the value is active energy, the same
 * resting-burn subtraction Wear's ActiveCalories.kt uses.
 */

export const CALORIE_MET = 3.5;
export const RESTING_MET = 1;

const MS_PER_HOUR = 3_600_000;

/**
 * Null without a usable bodyweight (never 0, so the UI shows nothing rather
 * than "0 kcal"). Negative or non-finite active time counts as none.
 */
export function estimateActiveKcal(bodyweightKg: number | null | undefined, activeMs: number): number | null {
  if (bodyweightKg == null || !Number.isFinite(bodyweightKg) || bodyweightKg <= 0) return null;
  const ms = Number.isFinite(activeMs) ? Math.max(0, activeMs) : 0;
  return (CALORIE_MET - RESTING_MET) * bodyweightKg * (ms / MS_PER_HOUR);
}
