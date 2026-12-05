/**
 * Keeps the Add Exercise picker's selection current. The picker holds the
 * selected exercises as objects and hands them back to whoever opened it; an
 * exercise edited from inside the picker (Exercise Detail, then Edit) must come
 * back as it now is, not as it was when it was ticked. Pure, node-tested.
 */
import type { ExerciseOut } from '../api/types.ts';

/**
 * A fresh copy of each selected exercise: from the list just fetched when it is
 * in it, else fetched by id (the filter or search may hide it). A null fetch
 * gives no copy, so the selection keeps the one it has.
 */
export async function freshSelected(
  ids: Iterable<string>,
  list: readonly ExerciseOut[],
  fetchOne: (id: string) => Promise<ExerciseOut | null>,
): Promise<Map<string, ExerciseOut>> {
  const inList = new Map(list.map((e) => [e.id, e]));
  const out = new Map<string, ExerciseOut>();
  await Promise.all(
    [...ids].map(async (id) => {
      const fresh = inList.get(id) ?? (await fetchOne(id));
      if (fresh) out.set(id, fresh);
    }),
  );
  return out;
}

/**
 * The selection with each entry swapped for its fresh copy. Only ids still
 * selected are touched (one deselected while the fetch ran stays out), the
 * order is kept, and an unchanged selection comes back as the same map.
 */
export function withFresh(
  prev: Map<string, ExerciseOut>,
  fresh: Map<string, ExerciseOut>,
): Map<string, ExerciseOut> {
  let changed = false;
  const next = new Map<string, ExerciseOut>();
  for (const [id, old] of prev) {
    const f = fresh.get(id) ?? old;
    if (f !== old) changed = true;
    next.set(id, f);
  }
  return changed ? next : prev;
}

/**
 * Items that hold an exercise (the routine editor's rows) with each one's
 * exercise swapped for its fresh copy. Unchanged, the same array comes back.
 */
export function refreshExercises<T extends { exercise: ExerciseOut }>(
  items: T[],
  fresh: ReadonlyMap<string, ExerciseOut>,
): T[] {
  let changed = false;
  const next = items.map((it) => {
    const f = fresh.get(it.exercise.id);
    if (!f || f === it.exercise) return it;
    changed = true;
    return { ...it, exercise: f };
  });
  return changed ? next : items;
}
