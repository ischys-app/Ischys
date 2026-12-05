/**
 * Favourite exercises (#177): one row per starred exercise, in the profile's
 * own database. Touches the DB — not node-tested.
 */
import { eq } from 'drizzle-orm';

import { db, type Executor } from '../db/client';
import * as schema from '../db/schema';
import { nowMs } from './ids';

export async function listFavoriteIds(exec: Executor = db): Promise<Set<string>> {
  const rows = await exec
    .select({ id: schema.favoriteExercises.exerciseId })
    .from(schema.favoriteExercises);
  return new Set(rows.map((r) => r.id));
}

export async function isFavorite(id: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.favoriteExercises.exerciseId })
    .from(schema.favoriteExercises)
    .where(eq(schema.favoriteExercises.exerciseId, id))
    .limit(1);
  return rows.length > 0;
}

export async function setFavorite(id: string, on: boolean): Promise<void> {
  if (on) {
    await db
      .insert(schema.favoriteExercises)
      .values({ exerciseId: id, createdAt: nowMs() })
      .onConflictDoNothing();
  } else {
    await db.delete(schema.favoriteExercises).where(eq(schema.favoriteExercises.exerciseId, id));
  }
}

/** The favourites' stored (English) names, for the JSON backup. */
export async function listFavoriteNames(exec: Executor = db): Promise<string[]> {
  const rows = await exec
    .select({ name: schema.exercises.name })
    .from(schema.favoriteExercises)
    .innerJoin(schema.exercises, eq(schema.exercises.id, schema.favoriteExercises.exerciseId));
  return rows.map((r) => r.name);
}
