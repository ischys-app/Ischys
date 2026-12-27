import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { buildExerciseArtSource } from '../../scripts/build-exercise-art.mjs';
import { FIGURES } from '../data/bodyMap.ts';
import { MUSCLE_REGIONS } from '../domain/muscleMap.ts';
import { exerciseArt, exerciseArtMuscles, exerciseArtSlug, musclesOnCard, exerciseArtSlugs, hasExerciseArt } from './exerciseArt.ts';

const FRONTEND = join(import.meta.dirname, '..', '..');
const TOOL = join(FRONTEND, '..', 'tools', 'exercise-art');
const coverage: { id: string; name: string }[] = JSON.parse(readFileSync(join(TOOL, 'coverage.json'), 'utf8'));
const mapping: Record<string, { recipe: string | null }> = JSON.parse(readFileSync(join(TOOL, 'mapping.json'), 'utf8'));

/** A closed polyline on the integer grid: "M x y l dx dy ... z", one or more. */
const POLYLINES = /^(M\d+ \d+l(-?\d+ ?)+z)+$/;

test('every exercise that had art keeps art, on both figures', () => {
  assert.equal(coverage.length, 174);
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
  assert.ok(total <= 4.2 * 1024 * 1024, `${total} bytes`);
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
