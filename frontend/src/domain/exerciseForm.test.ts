/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  formFromExercise,
  isFormChanged,
  isNameEmpty,
  nameError,
  patchFromForm,
  stepsFromText,
} from './exerciseForm.ts';

const EQUIP = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'other'];
const ex = {
  englishName: 'Pendlay Row', kind: 'weighted' as const, equipment: 'barbell',
  category: { id: 'back', name: 'Back' } as never,
  primary_muscle: { id: 'lats', name: 'Lats' } as never,
  secondary_muscles: [{ id: 'rear', name: 'Rear delts' }, { id: 'bi', name: 'Biceps' }] as never,
  how_to_steps: ['Hinge', 'Pull'],
};

test('prefills every field from the exercise', () => {
  assert.deepEqual(formFromExercise(ex, EQUIP), {
    name: 'Pendlay Row', categoryId: 'back', equipment: 'barbell', kind: 'weighted',
    primaryId: 'lats', secondaryIds: ['rear', 'bi'], howto: 'Hinge\nPull',
  });
});

test('an imported exercise with nothing set prefills empty', () => {
  const f = formFromExercise({ englishName: 'Row', kind: 'weighted', equipment: 'other', category: null,
    primary_muscle: null, secondary_muscles: [], how_to_steps: null }, EQUIP);
  assert.deepEqual(f, { name: 'Row', categoryId: null, equipment: 'other', kind: 'weighted',
    primaryId: null, secondaryIds: [], howto: '' });
});

test('unknown equipment prefills as none', () => {
  assert.equal(formFromExercise({ ...ex, equipment: 'smith' }, EQUIP).equipment, null);
});

test('steps: one per non-blank trimmed line, null when none', () => {
  assert.deepEqual(stepsFromText(' a \n\n b\n'), ['a', 'b']);
  assert.equal(stepsFromText(' \n '), null);
});

test('name emptiness ignores whitespace', () => {
  assert.equal(isNameEmpty('  '), true);
  assert.equal(isNameEmpty(' a '), false);
});

test('nothing changed when only whitespace, order or none/other differ', () => {
  const a = formFromExercise(ex, EQUIP);
  assert.equal(isFormChanged(a, { ...a }), false);
  assert.equal(isFormChanged(a, { ...a, name: ' Pendlay Row ' }), false);
  assert.equal(isFormChanged(a, { ...a, secondaryIds: ['bi', 'rear'] }), false);
  assert.equal(isFormChanged(a, { ...a, howto: 'Hinge\n\n Pull ' }), false);
  const other = { ...a, equipment: 'other' };
  assert.equal(isFormChanged(other, { ...other, equipment: null }), false);
});

test('any real edit counts as a change', () => {
  const a = formFromExercise(ex, EQUIP);
  for (const c of [{ name: 'Row' }, { categoryId: null }, { equipment: 'dumbbell' }, { kind: 'bodyweight' as const },
    { primaryId: 'traps' }, { secondaryIds: ['rear'] }, { howto: 'Hinge' }]) {
    assert.equal(isFormChanged(a, { ...a, ...c }), true, JSON.stringify(c));
  }
});

test('the patch carries every field, trimmed, with none equipment as other', () => {
  const f = { ...formFromExercise(ex, EQUIP), name: ' Row ', equipment: null };
  assert.deepEqual(patchFromForm(f, { kindLocked: false }), {
    name: 'Row', category_id: 'back', equipment: 'other', kind: 'weighted',
    primary_muscle_id: 'lats', secondary_muscle_ids: ['rear', 'bi'], how_to_steps: ['Hinge', 'Pull'],
  });
});

test('a locked kind is left out of the patch', () => {
  assert.equal('kind' in patchFromForm(formFromExercise(ex, EQUIP), { kindLocked: true }), false);
});

test('nameError: nothing on open, even for an empty name', () => {
  assert.equal(nameError('', { cleared: false, rejectedName: null }), null);
  assert.equal(nameError('Row', { cleared: false, rejectedName: null }), null);
});

test('nameError: required once the field has been emptied', () => {
  assert.equal(nameError('  ', { cleared: true, rejectedName: null }), 'required');
  assert.equal(nameError('Row', { cleared: true, rejectedName: null }), null);
});

test('nameError: taken while the name is still the one the save refused', () => {
  assert.equal(nameError('Bench ', { cleared: false, rejectedName: 'Bench' }), 'taken');
  assert.equal(nameError('Bench 2', { cleared: false, rejectedName: 'Bench' }), null);
});

test('nameError: an empty name reads as required, not taken', () => {
  assert.equal(nameError('', { cleared: true, rejectedName: 'Bench' }), 'required');
});
