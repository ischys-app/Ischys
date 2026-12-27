/**
 * Exercise picture lookup.
 *
 * The pictures are ours: the muscle-map body posed for each movement, with its
 * equipment, drawn by tools/exercise-art and bundled as path data in
 * `src/data/exerciseArt*.generated.ts` (`npm run art:exercises`).
 *
 * A picture is three frames of one movement. Each frame is layers: the body,
 * the equipment (in two tones), and one shape per muscle region, so the caller can light the
 * regions the exercise works (domain/exerciseArtLit.ts).
 *
 * Coverage is deliberately partial, and a match is only made when the picture
 * shows the same movement: showing a back squat on a hack squat is worse than
 * showing nothing. Everything unmatched falls back to the initials monogram,
 * which is the app's normal empty state.
 *
 * This module is the ONLY importer of the generated files, so regenerating the
 * art never reaches a component.
 */
// Explicit extensions: `liveActivityState.ts` imports this module and is covered
// by `node --test`, which resolves specifiers itself and needs the real filename.
import type { Figure } from '../data/bodyMap.ts';
import { ART_FEMALE } from '../data/exerciseArt.female.generated.ts';
import {
  ART_BY_EXERCISE_ID,
  ART_MUSCLES_BY_EXERCISE_ID,
  ART_SLUGS,
  ART_VIEWBOX,
} from '../data/exerciseArt.generated.ts';
import { ART_MALE } from '../data/exerciseArt.male.generated.ts';
import type { MuscleRegion } from '../domain/muscleMap.ts';

export type ArtFrame = {
  /** The figure's silhouette. */
  body: string;
  /** Bars, benches, cables. Empty when the movement uses none. */
  equipment: string;
  /** The part of the equipment drawn in its darker tone, over it: frames, recesses. Often empty. */
  shade: string;
  /** One shape per visible muscle region. */
  regions: readonly (readonly [MuscleRegion, string])[];
};

export type ExerciseArt = {
  /** The whole frame, e.g. `0 0 1000 1000`. */
  viewBox: string;
  /** A square around the figure and equipment across all frames, for small sizes. */
  tightViewBox: string;
  /** Start, middle and end of one rep. */
  frames: readonly ArtFrame[];
};

const BY_FIGURE = { male: ART_MALE, female: ART_FEMALE } as const;

/**
 * The picture for a catalog exercise on the given figure, or null when there is
 * none for it (the common case: callers render their own fallback).
 */
export function exerciseArt(exerciseId: string | null | undefined, figure: Figure): ExerciseArt | null {
  const slug = exerciseArtSlug(exerciseId);
  if (!slug) return null;
  const art = BY_FIGURE[figure]?.[slug];
  if (!art) return null;
  return {
    viewBox: ART_VIEWBOX,
    tightViewBox: art.tight.join(' '),
    // The build checks every region name against MUSCLE_REGIONS.
    frames: art.frames as unknown as readonly ArtFrame[],
  };
}

/** True when there is a picture for this exercise. */
export function hasExerciseArt(exerciseId: string | null | undefined): boolean {
  return exerciseArtSlug(exerciseId) !== undefined;
}

/**
 * The picture's slug, or undefined when there is none.
 *
 * The Live Activity widget is a separate process with no JS: it carries the same
 * art as pre-rasterised images keyed by slug (see scripts/build-widget-art.mjs),
 * so the slug, not the path data, is what crosses to the Lock Screen card.
 */
export function exerciseArtSlug(exerciseId: string | null | undefined): string | undefined {
  if (!exerciseId) return undefined;
  const slug = ART_BY_EXERCISE_ID[exerciseId];
  if (!slug || !ART_MALE[slug]) return undefined;
  return slug;
}

/** Every picture's slug. */
export function exerciseArtSlugs(): readonly string[] {
  return ART_SLUGS;
}

/**
 * The muscles the catalog gives a pictured exercise, for places that hold only
 * its id (a workout card, a list row). A screen that holds the exercise itself
 * passes its live muscles instead, so an edit shows there.
 */
export function exerciseArtMuscles(
  exerciseId: string | null | undefined,
): { primary: string | null; secondary: readonly string[] } {
  const row = exerciseId ? ART_MUSCLES_BY_EXERCISE_ID[exerciseId] : undefined;
  return row ? { primary: row[0], secondary: row[1] } : { primary: null, secondary: [] };
}

/**
 * The muscles a workout card's picture lights: the exercise's own when the card
 * carries them (so an edited exercise shows its edit mid-workout, and one edited
 * to no muscles lights nothing), the catalog's when it does not.
 */
export function musclesOnCard(exercise: {
  exerciseCatalogId?: string;
  primaryMuscle?: string | null;
  secondaryMuscles?: readonly string[];
}): { primary: string | null; secondary: readonly string[] } {
  if (exercise.primaryMuscle === undefined && exercise.secondaryMuscles === undefined) {
    return exerciseArtMuscles(exercise.exerciseCatalogId);
  }
  return { primary: exercise.primaryMuscle ?? null, secondary: exercise.secondaryMuscles ?? [] };
}
