/**
 * Completed workouts of the active profile, shaped for sharing as text (#181).
 * Names come out display-ready (catalog exercises and default workout names
 * translated, custom names as typed); the formatter in domain/shareText.ts
 * does the rest.
 */
import { and, asc, eq, gte, inArray } from 'drizzle-orm';

import { db } from '../db/client';
import * as schema from '../db/schema';
import type { ExerciseKind, SetType } from '../api/types';
import type { ShareWorkout } from '../domain/shareText';
import { exerciseLabel } from '../i18n/catalogNames';
import { getLang } from '../i18n/current';
import { workoutLabel } from '../i18n/defaultLabels';

type WorkoutRow = typeof schema.workouts.$inferSelect;

async function toShareWorkout(w: WorkoutRow): Promise<ShareWorkout> {
  const lang = getLang();
  const wes = await db
    .select()
    .from(schema.workoutExercises)
    .where(eq(schema.workoutExercises.workoutId, w.id))
    .orderBy(asc(schema.workoutExercises.position));
  const exRows = wes.length
    ? await db.select().from(schema.exercises).where(inArray(schema.exercises.id, wes.map((we) => we.exerciseId)))
    : [];
  const exById = new Map(exRows.map((e) => [e.id, e]));
  const exercises = [];
  for (const we of wes) {
    const ex = exById.get(we.exerciseId);
    const sets = await db
      .select()
      .from(schema.workoutSets)
      .where(eq(schema.workoutSets.workoutExerciseId, we.id))
      .orderBy(asc(schema.workoutSets.position));
    exercises.push({
      name: ex ? exerciseLabel(ex, lang) : '',
      note: we.note,
      kind: (ex?.kind ?? 'weighted') as ExerciseKind,
      sets: sets.map((s) => ({
        type: s.type as SetType,
        weightKg: s.weight,
        reps: s.reps,
        done: s.done !== 0,
        isPr: s.isPr !== 0,
        rpe: s.rpe ?? null,
      })),
    });
  }
  return {
    id: w.id,
    name: workoutLabel(w.name),
    startedAt: w.startedAt,
    durationSeconds: w.durationSeconds,
    notes: w.notes,
    exercises,
  };
}

/** Completed workouts started at or after `fromMs`, oldest first. */
export async function listShareWorkoutsSince(fromMs: number): Promise<ShareWorkout[]> {
  const rows = await db
    .select()
    .from(schema.workouts)
    .where(and(eq(schema.workouts.status, 'completed'), gte(schema.workouts.startedAt, fromMs)))
    .orderBy(asc(schema.workouts.startedAt));
  const out: ShareWorkout[] = [];
  for (const w of rows) out.push(await toShareWorkout(w));
  return out;
}

/** One completed workout, or null when it doesn't exist. */
export async function getShareWorkout(workoutId: string): Promise<ShareWorkout | null> {
  const [w] = await db.select().from(schema.workouts).where(eq(schema.workouts.id, workoutId));
  return w ? toShareWorkout(w) : null;
}
