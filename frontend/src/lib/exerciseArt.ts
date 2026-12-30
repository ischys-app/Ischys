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
import catalog from '../../assets/catalog/catalog.json' with { type: 'json' };
import type { Figure } from '../data/bodyMap.ts';
import { ART_FEMALE } from '../data/exerciseArt.female.generated.ts';
import {
  ART_BY_EXERCISE_ID,
  ART_MUSCLES_BY_EXERCISE_ID,
  ART_SLUGS,
  ART_VIEWBOX,
} from '../data/exerciseArt.generated.ts';
import { ART_MALE } from '../data/exerciseArt.male.generated.ts';
import { fold } from '../domain/fold.ts';
import { onProfileSwitch } from './activeProfile.ts';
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
  const slug = ART_BY_EXERCISE_ID[pictured(exerciseId)];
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
  const row = exerciseId ? ART_MUSCLES_BY_EXERCISE_ID[pictured(exerciseId)] : undefined;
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

// ---------------------------------------------------------------- custom exercises
//
// A custom exercise (made by hand or by an import) has no catalog id, so nothing
// above finds it a picture. When its name says it is a movement the catalog
// pictures, it borrows that one. The match is on the words of the name, never
// on likeness: the same words in any order, case or punctuation.

/** Short names people type, to the catalog exercise they mean. Checked by the tests. */
export const ART_NAME_ALIASES: Readonly<Record<string, string>> = {
  bss: 'Bulgarian Split Squat',
  rfess: 'Bulgarian Split Squat',
  'rear foot elevated split squat': 'Bulgarian Split Squat',
  rdl: 'Romanian Deadlift',
  'pull up': 'Pullups',
  'chin up': 'Chin-Up',
};

/** Words that carry no meaning in a name. */
const FILLER = new Set(['with', 'the', 'a']);
/** Equipment values that also appear as a word in names ("Bench Press (Dumbbell)"). */
const GEAR = new Set(['barbell', 'dumbbell', 'cable', 'kettlebell', 'band', 'machine']);

/** The name's words, singular, sorted: equal for two spellings of one name. */
function nameKey(name: string, extraWord?: string): string {
  const words = fold(name)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
  if (extraWord) words.push(extraWord);
  return [...new Set(words)].sort().join(' ');
}

let nameIndex: Map<string, string> | undefined;

/** Name key -> pictured catalog exercise id. A key two different pictures claim is left out. */
function pictureByName(): Map<string, string> {
  if (nameIndex) return nameIndex;
  const pictured = catalog.exercises.filter((e) => exerciseArtSlug(e.id) !== undefined);
  const collect = (rows: readonly (readonly [string, string])[]): Map<string, string> => {
    const out = new Map<string, string>();
    const clash = new Set<string>();
    for (const [key, id] of rows) {
      const had = out.get(key);
      if (had !== undefined && ART_BY_EXERCISE_ID[had] !== ART_BY_EXERCISE_ID[id]) clash.add(key);
      else if (had === undefined) out.set(key, id);
    }
    for (const key of clash) out.delete(key);
    return out;
  };
  const exact = collect(pictured.map((e) => [nameKey(e.name), e.id] as const));
  // "Bulgarian Split Squat" is done with dumbbells, so "... (Dumbbell)" is the same exercise.
  const geared = collect(
    pictured.filter((e) => GEAR.has(e.equipment)).map((e) => [nameKey(e.name, e.equipment), e.id] as const),
  );
  const index = new Map(geared);
  for (const [alias, name] of Object.entries(ART_NAME_ALIASES)) {
    const row = pictured.find((e) => e.name === name);
    if (row) index.set(nameKey(alias), row.id);
  }
  for (const [key, id] of exact) index.set(key, id);
  nameIndex = index;
  return index;
}

/**
 * The pictured catalog exercise a name means, or undefined. `equipment` is the
 * exercise's own: it stands in for a word the name leaves out ("Hip Thrust",
 * barbell), after the name alone has been tried.
 */
export function artExerciseIdForName(name: string, equipment?: string | null): string | undefined {
  const index = pictureByName();
  const key = nameKey(name);
  if (!key) return undefined;
  return index.get(key) ?? (equipment && GEAR.has(equipment) ? index.get(nameKey(name, equipment)) : undefined);
}

type NamedExercise = { id: string; name: string; equipment?: string | null; isCustom?: number | boolean };

/** Custom exercise id -> the pictured catalog exercise its name means. */
const customPictures = new Map<string, string>();
// Custom exercises are per profile; the next profile's are read once it is active.
onProfileSwitch(() => customPictures.clear());

function pictured(exerciseId: string): string {
  return customPictures.get(exerciseId) ?? exerciseId;
}

/** Records (or forgets) one exercise's borrowed picture; call it with the row as loaded. */
export function noteCustomExercise(row: NamedExercise): void {
  const match = row.isCustom ? artExerciseIdForName(row.name, row.equipment) : undefined;
  if (match) customPictures.set(row.id, match);
  else customPictures.delete(row.id);
}

/** Replaces what is known about custom exercises: at launch and on a profile switch. */
export function setCustomExercises(rows: readonly NamedExercise[]): void {
  customPictures.clear();
  for (const row of rows) noteCustomExercise(row);
}
