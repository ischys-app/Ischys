/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  checkExercisePatch,
  checkNewExerciseName,
  exerciseNameKey,
  exerciseRowPatch,
  patchChangesKind,
  uniqueIds,
} from './exercisePatch.ts';

const custom = { isCustom: true, kind: 'weighted' };
const catalog = { isCustom: false, kind: 'weighted' };

test('a custom exercise accepts every field', () => {
  const r = checkExercisePatch(custom, {
    name: 'Pendlay Row', category_id: 'c1', equipment: 'barbell', kind: 'bodyweight',
    primary_muscle_id: 'm1', secondary_muscle_ids: ['m2'], how_to_steps: ['Pull'],
  }, false);
  assert.equal(r.ok, true);
});

test('the name is trimmed', () => {
  const r = checkExercisePatch(custom, { name: '  Pendlay Row  ' }, false);
  assert.deepEqual(r, { ok: true, patch: { name: 'Pendlay Row' } });
});

test('an empty or blank name is refused', () => {
  assert.deepEqual(checkExercisePatch(custom, { name: '   ' }, false), { ok: false, reason: 'empty_name' });
  assert.deepEqual(checkExercisePatch(catalog, { name: '' }, false), { ok: false, reason: 'empty_name' });
});

test('structural fields are refused on a catalog exercise', () => {
  for (const patch of [{ category_id: 'c' }, { equipment: 'barbell' }, { kind: 'bodyweight' as const },
    { primary_muscle_id: 'm' }, { secondary_muscle_ids: [] }]) {
    assert.deepEqual(checkExercisePatch(catalog, patch, false), { ok: false, reason: 'not_custom' }, JSON.stringify(patch));
  }
});

test('demo_url and name stay allowed on catalog exercises', () => {
  // DemoSlot and the merge flow's rename write these on catalog rows.
  assert.equal(checkExercisePatch(catalog, { demo_url: 'file:///a.mp4' }, true).ok, true);
  assert.equal(checkExercisePatch(catalog, { name: 'Bench' }, true).ok, true);
  assert.equal(checkExercisePatch(catalog, { how_to_steps: null }, true).ok, true);
});

test('a kind change is refused once sets are logged', () => {
  assert.deepEqual(checkExercisePatch(custom, { kind: 'bodyweight' }, true), { ok: false, reason: 'kind_locked' });
});

test('a kind change is allowed before any set is logged', () => {
  assert.deepEqual(checkExercisePatch(custom, { kind: 'bodyweight' }, false), { ok: true, patch: { kind: 'bodyweight' } });
});

test('same kind is not a change, even with logged sets', () => {
  const r = checkExercisePatch(custom, { kind: 'weighted', name: 'X' }, true);
  assert.deepEqual(r, { ok: true, patch: { name: 'X' } });
  assert.equal(patchChangesKind(custom, { kind: 'weighted' }), false);
  assert.equal(patchChangesKind(custom, { kind: 'bodyweight' }), true);
  assert.equal(patchChangesKind(custom, {}), false);
});

// --- Duplicate names. The launch-time de-duplication folds exercises whose
// names match case-insensitively once trimmed, so an edit that gave a custom
// exercise another exercise's name would be silently merged into it.

test('the name key is the de-duplication key: trimmed and lower-cased', () => {
  assert.equal(exerciseNameKey('  Bench PRESS '), 'bench press');
  assert.equal(exerciseNameKey('ΚΑΜΨΕΙΣ'), 'καμψεις');
});

test("a name another exercise already has is refused, whatever the case or spacing", () => {
  const others = ['Bench Press', 'Row'];
  assert.deepEqual(
    checkExercisePatch({ ...custom, name: 'My Press' }, { name: '  bench PRESS ' }, false, others),
    { ok: false, reason: 'duplicate_name' },
  );
  assert.deepEqual(
    checkExercisePatch({ ...custom, name: 'Ζ' }, { name: 'καμψεις' }, false, ['ΚΑΜΨΕΙΣ']),
    { ok: false, reason: 'duplicate_name' },
  );
});

test('a free name is accepted', () => {
  assert.deepEqual(
    checkExercisePatch({ ...custom, name: 'My Press' }, { name: 'Pendlay Row' }, false, ['Bench Press']),
    { ok: true, patch: { name: 'Pendlay Row' } },
  );
});

test("re-casing the exercise's own name is not a duplicate", () => {
  assert.deepEqual(
    checkExercisePatch({ ...custom, name: 'pendlay row' }, { name: 'Pendlay Row' }, false, ['Bench Press']),
    { ok: true, patch: { name: 'Pendlay Row' } },
  );
});

test('an unchanged name is not refused even if a duplicate already exists', () => {
  // Saving muscles on an exercise the launch de-dup skipped must still work.
  assert.equal(checkExercisePatch({ ...custom, name: 'Row' }, { name: 'Row', primary_muscle_id: 'm' }, false, ['row']).ok, true);
});

test('without the other names there is no duplicate check (the merge flow rename)', () => {
  assert.equal(checkExercisePatch(catalog, { name: 'Bench Press' }, false).ok, true);
});

test('an empty name is reported before a duplicate one', () => {
  assert.deepEqual(checkExercisePatch(custom, { name: ' ' }, false, ['']), { ok: false, reason: 'empty_name' });
});

test('row patch maps fields to columns, recomputes initials and stamps updatedAt', () => {
  assert.deepEqual(
    exerciseRowPatch({ name: 'Pendlay Row', category_id: null, equipment: 'barbell', kind: 'weighted',
      primary_muscle_id: 'm1', how_to_steps: ['a'], demo_url: null, secondary_muscle_ids: ['x'] }, 42),
    { updatedAt: 42, name: 'Pendlay Row', initials: 'PR', categoryId: null, equipment: 'barbell', kind: 'weighted',
      primaryMuscleId: 'm1', howToSteps: ['a'], demoUrl: null },
  );
  assert.deepEqual(exerciseRowPatch({}, 7), { updatedAt: 7 });
});

test('uniqueIds keeps first-seen order', () => {
  assert.deepEqual(uniqueIds(['b', 'a', 'b']), ['b', 'a']);
});

// --- a new exercise's name ---------------------------------------------------

test('a new exercise takes a trimmed, unused name', () => {
  assert.deepEqual(checkNewExerciseName('  Pendlay Row ', ['Bench Press']), { ok: true, name: 'Pendlay Row' });
});

test('a new exercise may not take a name another has, under the de-duplication key', () => {
  assert.deepEqual(checkNewExerciseName('bench press ', ['Bench Press']), { ok: false, reason: 'duplicate_name' });
  assert.deepEqual(checkNewExerciseName('ЖИМ ЛЁЖА', ['Жим лёжа']), { ok: false, reason: 'duplicate_name' });
});

test('a new exercise needs a name', () => {
  assert.deepEqual(checkNewExerciseName('   ', []), { ok: false, reason: 'empty_name' });
});
