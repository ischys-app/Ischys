import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { buildExerciseArtSource } from '../../scripts/build-exercise-art.mjs';
import { FIGURES } from '../data/bodyMap.ts';
import { MUSCLE_REGIONS } from '../domain/muscleMap.ts';
import catalog from '../../assets/catalog/catalog.json' with { type: 'json' };
import {
  ART_NAME_ALIASES,
  artExerciseIdForName,
  exerciseArt,
  exerciseArtMuscles,
  exerciseArtSlug,
  exerciseArtSlugs,
  hasExerciseArt,
  musclesOnCard,
  noteCustomExercise,
  setCustomExercises,
} from './exerciseArt.ts';

/** A catalog exercise's id by its English name. */
function idOf(name: string): string {
  const row = catalog.exercises.find((e) => e.name === name);
  assert.ok(row, `no catalog exercise named ${name}`);
  return row.id;
}

const FRONTEND = join(import.meta.dirname, '..', '..');
const TOOL = join(FRONTEND, '..', 'tools', 'exercise-art');
const coverage: { id: string; name: string }[] = JSON.parse(readFileSync(join(TOOL, 'coverage.json'), 'utf8'));
const mapping: Record<string, { recipe: string | null }> = JSON.parse(readFileSync(join(TOOL, 'mapping.json'), 'utf8'));

/** A closed polyline on the integer grid: "M x y l dx dy ... z", one or more. */
const POLYLINES = /^(M\d+ \d+l(-?\d+ ?)+z)+$/;

test('every covered exercise has art, on both figures', () => {
  assert.equal(coverage.length, 584);
  for (const { id, name } of coverage) {
    if (mapping[id].recipe === null) continue;
    for (const f of FIGURES) assert.ok(exerciseArt(id, f), `${name} ${f}`);
    assert.ok(hasExerciseArt(id), name);
    assert.equal(exerciseArtSlug(id), mapping[id].recipe);
  }
});

test('frames: three per picture, known regions, integer polyline paths', () => {
  const known = new Set<string>(MUSCLE_REGIONS);
  for (const { id } of coverage) {
    for (const f of FIGURES) {
      const art = exerciseArt(id, f);
      if (!art) continue;
      assert.equal(art.frames.length, 3);
      assert.equal(art.viewBox, '0 0 1000 1000');
      assert.match(art.tightViewBox, /^\d+ \d+ \d+ \d+$/);
      for (const frame of art.frames) {
        assert.match(frame.body, POLYLINES);
        if (frame.equipment) assert.match(frame.equipment, POLYLINES);
        if (frame.shade) assert.match(frame.shade, POLYLINES);
        assert.ok(frame.regions.length > 0);
        for (const [region, d] of frame.regions) {
          assert.ok(known.has(region), region);
          assert.match(d, POLYLINES);
        }
      }
    }
  }
});

test('the tight box is a square inside the view box', () => {
  for (const { id } of coverage) {
    for (const f of FIGURES) {
      const art = exerciseArt(id, f);
      if (!art) continue;
      const [x, y, w, h] = art.tightViewBox.split(' ').map(Number);
      assert.equal(w, h);
      assert.ok(x >= 0 && y >= 0 && x + w <= 1000 && y + h <= 1000);
    }
  }
});

test('both figures have the same pictures', () => {
  const slugs = exerciseArtSlugs();
  assert.equal(new Set(slugs).size, slugs.length);
  const used = new Set(Object.values(mapping).map((m) => m.recipe).filter(Boolean));
  assert.deepEqual([...slugs].sort(), [...used].sort());
});

test('the generated modules equal the tool output', () => {
  for (const [file, source] of Object.entries(buildExerciseArtSource())) {
    assert.equal(readFileSync(join(FRONTEND, 'src', 'data', file), 'utf8'), source, file);
  }
});

test('unknown or missing id gives null', () => {
  assert.equal(exerciseArt('nope', 'male'), null);
  assert.equal(exerciseArt(null, 'female'), null);
  assert.equal(exerciseArt(undefined, 'male'), null);
  assert.equal(hasExerciseArt('nope'), false);
  assert.equal(exerciseArtSlug('nope'), undefined);
});

test('generated art stays within the size budget', () => {
  const total = Object.keys(buildExerciseArtSource()).reduce(
    (sum, file) => sum + statSync(join(FRONTEND, 'src', 'data', file)).size,
    0,
  );
  assert.ok(total <= 11 * 1024 * 1024, `${total} bytes`);
});

test('a pictured exercise carries the catalog muscles; an unknown one carries none', () => {
  const catalog = JSON.parse(readFileSync(join(FRONTEND, 'assets', 'catalog', 'catalog.json'), 'utf8'));
  const squat = catalog.exercises.find((e: { name: string }) => e.name === 'Barbell Squat');
  const names = new Map<string, string>(catalog.muscles.map((m: { id: string; name: string }) => [m.id, m.name]));
  const m = exerciseArtMuscles(squat.id);
  assert.equal(m.primary, names.get(squat.primaryMuscleId));
  assert.deepEqual([...m.secondary], squat.secondaryMuscleIds.map((id: string) => names.get(id)));
  assert.deepEqual(exerciseArtMuscles('nope'), { primary: null, secondary: [] });
  assert.deepEqual(exerciseArtMuscles(null), { primary: null, secondary: [] });
});

test('equipment carries its darker tone: a loaded bar has one, a bodyweight movement has none', () => {
  const idOf = (recipe: string) => Object.keys(mapping).find((id) => mapping[id].recipe === recipe);
  for (const f of FIGURES) {
    for (const frame of exerciseArt(idOf('bench-press'), f)!.frames) assert.ok(frame.shade.length > 0);
    for (const frame of exerciseArt(idOf('plank'), f)!.frames) assert.equal(frame.shade, '');
  }
});

test('a workout card lights the exercise\'s own muscles when it carries them, the catalog\'s otherwise', () => {
  const catalog = JSON.parse(readFileSync(join(FRONTEND, 'assets', 'catalog', 'catalog.json'), 'utf8'));
  const squat = catalog.exercises.find((e: { name: string }) => e.name === 'Barbell Squat');
  // edited: the card shows the edit
  assert.deepEqual(
    musclesOnCard({ exerciseCatalogId: squat.id, primaryMuscle: 'Glutes', secondaryMuscles: ['Calves'] }),
    { primary: 'Glutes', secondary: ['Calves'] },
  );
  // edited to none: nothing lit, not the catalog's
  assert.deepEqual(musclesOnCard({ exerciseCatalogId: squat.id, primaryMuscle: null, secondaryMuscles: [] }), {
    primary: null,
    secondary: [],
  });
  // a card that holds no muscles falls back to the catalog
  assert.deepEqual(musclesOnCard({ exerciseCatalogId: squat.id }), exerciseArtMuscles(squat.id));
});

test('a custom exercise named like a pictured movement gets that picture', () => {
  const slugFor = (name: string, equipment?: string) => exerciseArtSlug(artExerciseIdForName(name, equipment));
  // The plain name, whatever the case, punctuation or word order.
  assert.equal(slugFor('bulgarian split squat'), 'split-squat');
  assert.equal(slugFor('Squat, Bulgarian Split'), 'split-squat');
  // "Name (Equipment)", as other apps export it, and plurals.
  assert.equal(slugFor('Bulgarian Split Squat (Dumbbell)'), 'split-squat');
  assert.equal(slugFor('Bulgarian Split Squats (Barbell)'), 'barbell-bulgarian-split-squat');
  // The exercise's own equipment stands in for a word the name leaves out.
  assert.equal(slugFor('Bulgarian Split Squat', 'barbell'), 'split-squat');
  assert.equal(slugFor('Hip Thrust', 'barbell'), exerciseArtSlug(idOf('Barbell Hip Thrust')));
  // Common short names.
  assert.equal(slugFor('RDL'), exerciseArtSlug(idOf('Romanian Deadlift')));
  assert.equal(slugFor('BSS'), 'split-squat');
  // No guess: a different movement, or a catalog movement that has no picture.
  assert.equal(artExerciseIdForName('Bulgarian Split Jump'), undefined);
  assert.equal(artExerciseIdForName('Split Jerk'), undefined);
  assert.equal(artExerciseIdForName(''), undefined);
});

test('every short name points at a pictured catalog exercise', () => {
  for (const [alias, name] of Object.entries(ART_NAME_ALIASES)) {
    assert.ok(hasExerciseArt(idOf(name)), `${alias} -> ${name}`);
  }
});

test('custom exercises resolve through the registry, catalog ids are untouched', () => {
  const squat = idOf('Bulgarian Split Squat');
  setCustomExercises([
    { id: 'c1', name: 'Bulgarian Split Squat (Dumbbell)', equipment: 'dumbbell', isCustom: 1 },
    { id: 'c2', name: 'My secret move', equipment: 'other', isCustom: 1 },
  ]);
  assert.equal(exerciseArtSlug('c1'), 'split-squat');
  assert.deepEqual(exerciseArtMuscles('c1'), exerciseArtMuscles(squat));
  assert.ok(exerciseArt('c1', 'female'));
  assert.equal(exerciseArtSlug('c2'), undefined);
  // A rename is picked up one row at a time, in both directions.
  noteCustomExercise({ id: 'c2', name: 'RDL', equipment: 'barbell', isCustom: 1 });
  assert.equal(exerciseArtSlug('c2'), exerciseArtSlug(idOf('Romanian Deadlift')));
  noteCustomExercise({ id: 'c1', name: 'Something else', equipment: 'dumbbell', isCustom: 1 });
  assert.equal(exerciseArtSlug('c1'), undefined);
  // A catalog row is never re-pointed by its name.
  noteCustomExercise({ id: idOf('Split Jerk'), name: 'RDL', equipment: 'barbell', isCustom: 0 });
  assert.equal(exerciseArtSlug(idOf('Split Jerk')), undefined);
  setCustomExercises([]);
  assert.equal(exerciseArtSlug('c2'), undefined);
});
