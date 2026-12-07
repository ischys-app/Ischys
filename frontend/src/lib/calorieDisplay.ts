/**
 * How active calories read on the workout header and the Summary (design
 * handoff: phone calories). Pure, so it is node-tested.
 */

/** Whole kcal, rounded down, never grouped ("1234", not "1,234"). */
export function formatKcal(kcal: number): string {
  return String(Math.max(0, Math.floor(kcal)));
}

/**
 * The CAL column's flex in the header strip: 0.85 like HR, widened to 1 when
 * HR and " est." show together, so "123 est." fits in five columns.
 */
export function calColumnFlex(hrShown: boolean, estimated: boolean): number {
  return hrShown && estimated ? 1 : 0.85;
}

/**
 * The "Set your bodyweight to estimate calories" link on the Summary: only
 * right after a finish that got no calories, with no bodyweight set. Never
 * from History: nothing would change for that workout.
 */
export function showSetBodyweightLink(a: {
  activeKcal: number | null | undefined;
  justFinished: boolean;
  bodyweightKg: number | null;
}): boolean {
  return a.activeKcal == null && a.justFinished && a.bodyweightKg == null;
}

/**
 * Whether the header shows the CAL column at all. An estimate starts at 0 and
 * the design never shows "0", so the column waits for the first whole kcal.
 */
export function showCalColumn(kcal: number | null | undefined): boolean {
  return kcal != null && kcal >= 1;
}
