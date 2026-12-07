/**
 * The rules for changing an exercise row. Pure, node-tested.
 *
 * The edit form already keeps the user inside these rules; `patchExercise` in
 * the repo runs them again as the defence in depth behind it, so no caller can
 * reshape a catalog exercise, change the kind of one with logged sets, or give
 * an exercise a name the launch-time de-duplication would fold into another.
 */
import type { ExerciseKind } from '../api/types.ts';
import { initialsOf } from '../data/initials.ts';

export type ExercisePatch = Partial<{
  name: string;
  category_id: string | null;
  equipment: string;
  kind: ExerciseKind;
  primary_muscle_id: string | null;
  secondary_muscle_ids: string[];
  how_to_steps: string[] | null;
  demo_url: string | null;
}>;

export type PatchRejection = 'not_custom' | 'kind_locked' | 'empty_name' | 'duplicate_name';

/** Fields that reshape what an exercise is: only exercises the user owns take them. */
export const CUSTOM_ONLY_FIELDS: readonly (keyof ExercisePatch)[] = [
  'category_id',
  'equipment',
  'kind',
  'primary_muscle_id',
  'secondary_muscle_ids',
];

/**
 * The key two exercise names are "the same" under: trimmed, lower-cased. This
 * is what `dedupeExercisesByName` folds on at launch, so the two must agree.
 */
export function exerciseNameKey(name: string): string {
  return name.trim().toLowerCase();
}

export function patchChangesKind(current: { kind: string }, patch: ExercisePatch): boolean {
  return patch.kind !== undefined && patch.kind !== current.kind;
}

/**
 * Validates and normalises a patch. Rules, in order: a present name is trimmed
 * and must not be empty; structural fields are refused on a non-custom row;
 * when `otherNames` (the stored names of every OTHER exercise) is given, a name
 * whose key changes and matches one of them is refused; a kind equal to the
 * current one is dropped; a remaining kind change is refused once sets exist.
 *
 * Without `otherNames` there is no duplicate check (the merge flow's rename).
 * A name whose key is unchanged is never refused as a duplicate, so an
 * exercise that already shares a name can still be saved.
 */
export function checkExercisePatch(
  current: { isCustom: boolean; kind: string; name?: string },
  patch: ExercisePatch,
  hasLoggedSets: boolean,
  otherNames?: Iterable<string>,
): { ok: true; patch: ExercisePatch } | { ok: false; reason: PatchRejection } {
  const out: ExercisePatch = { ...patch };
  if (out.name !== undefined) {
    out.name = out.name.trim();
    if (!out.name) return { ok: false, reason: 'empty_name' };
  }
  if (!current.isCustom && CUSTOM_ONLY_FIELDS.some((f) => out[f] !== undefined)) {
    return { ok: false, reason: 'not_custom' };
  }
  if (out.name !== undefined && otherNames !== undefined) {
    const key = exerciseNameKey(out.name);
    const unchanged = current.name !== undefined && exerciseNameKey(current.name) === key;
    if (!unchanged) {
      for (const other of otherNames) {
        if (exerciseNameKey(other) === key) return { ok: false, reason: 'duplicate_name' };
      }
    }
  }
  if (out.kind !== undefined && !patchChangesKind(current, out)) delete out.kind;
  if (out.kind !== undefined && hasLoggedSets) return { ok: false, reason: 'kind_locked' };
  return { ok: true, patch: out };
}

/**
 * A new exercise's name, under the same rules as a rename: trimmed, not empty,
 * and not one `otherNames` (every stored exercise) already has, which the
 * launch-time de-duplication would otherwise silently merge it into.
 */
export function checkNewExerciseName(
  name: string,
  otherNames: Iterable<string>,
): { ok: true; name: string } | { ok: false; reason: 'empty_name' | 'duplicate_name' } {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, reason: 'empty_name' };
  const key = exerciseNameKey(trimmed);
  for (const other of otherNames) {
    if (exerciseNameKey(other) === key) return { ok: false, reason: 'duplicate_name' };
  }
  return { ok: true, name: trimmed };
}

/** The `exercises` columns a checked patch writes. Secondary muscles live in their own table. */
export function exerciseRowPatch(patch: ExercisePatch, now: number): Record<string, unknown> {
  const row: Record<string, unknown> = { updatedAt: now };
  if (patch.name !== undefined) {
    row.name = patch.name;
    row.initials = initialsOf(patch.name);
  }
  if (patch.category_id !== undefined) row.categoryId = patch.category_id;
  if (patch.equipment !== undefined) row.equipment = patch.equipment;
  if (patch.kind !== undefined) row.kind = patch.kind;
  if (patch.primary_muscle_id !== undefined) row.primaryMuscleId = patch.primary_muscle_id;
  if (patch.how_to_steps !== undefined) row.howToSteps = patch.how_to_steps;
  if (patch.demo_url !== undefined) row.demoUrl = patch.demo_url;
  return row;
}

export function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}
