/**
 * The exercise form's edit mode, minus the UI: prefill from an exercise,
 * whether anything really changed, and the patch to save. Pure, node-tested.
 */
import type { ExerciseKind, ExerciseOut } from '../api/types.ts';
import type { ExercisePatch } from './exercisePatch.ts';

export type ExerciseFormState = {
  name: string;
  categoryId: string | null;
  /** null = no equipment picked; saved as 'other'. */
  equipment: string | null;
  kind: ExerciseKind;
  primaryId: string | null;
  secondaryIds: string[];
  /** One step per line, as typed. */
  howto: string;
};

/**
 * The form as the exercise stands. The name is the stored (English) name —
 * for a custom exercise also its label. Equipment the form has no option for
 * prefills as none.
 */
export function formFromExercise(
  ex: Pick<
    ExerciseOut,
    'englishName' | 'category' | 'equipment' | 'kind' | 'primary_muscle' | 'secondary_muscles' | 'how_to_steps'
  >,
  equipmentValues: readonly string[],
): ExerciseFormState {
  return {
    name: ex.englishName,
    categoryId: ex.category?.id ?? null,
    equipment: equipmentValues.includes(ex.equipment) ? ex.equipment : null,
    kind: ex.kind,
    primaryId: ex.primary_muscle?.id ?? null,
    secondaryIds: (ex.secondary_muscles ?? []).map((m) => m.id),
    howto: (ex.how_to_steps ?? []).join('\n'),
  };
}

/** One step per non-blank line, trimmed; null when there are none. */
export function stepsFromText(howto: string): string[] | null {
  const steps = howto
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return steps.length > 0 ? steps : null;
}

export function isNameEmpty(name: string): boolean {
  return name.trim().length === 0;
}

/**
 * The error line under the name field. "Required" only once the user has
 * emptied the field (never on open); "taken" while the name is still the one
 * a save refused as another exercise's.
 */
export function nameError(
  name: string,
  o: { cleared: boolean; rejectedName: string | null },
): 'required' | 'taken' | null {
  if (isNameEmpty(name)) return o.cleared ? 'required' : null;
  if (o.rejectedName !== null && name.trim() === o.rejectedName.trim()) return 'taken';
  return null;
}

/** What the form would save, normalised so whitespace, order and none/other don't count as edits. */
function normalised(f: ExerciseFormState): string {
  return JSON.stringify([
    f.name.trim(),
    f.categoryId,
    f.equipment ?? 'other',
    f.kind,
    f.primaryId,
    [...f.secondaryIds].sort(),
    stepsFromText(f.howto),
  ]);
}

export function isFormChanged(initial: ExerciseFormState, current: ExerciseFormState): boolean {
  return normalised(initial) !== normalised(current);
}

/** Every field, trimmed; a locked kind is left out so the repo never sees a kind change. */
export function patchFromForm(form: ExerciseFormState, opts: { kindLocked: boolean }): ExercisePatch {
  const patch: ExercisePatch = {
    name: form.name.trim(),
    category_id: form.categoryId,
    equipment: form.equipment ?? 'other',
    primary_muscle_id: form.primaryId,
    secondary_muscle_ids: [...form.secondaryIds],
    how_to_steps: stepsFromText(form.howto),
  };
  if (!opts.kindLocked) patch.kind = form.kind;
  return patch;
}
