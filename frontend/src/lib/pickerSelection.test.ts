/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ExerciseOut } from '../api/types.ts';
import { freshSelected, refreshExercises, withFresh } from './pickerSelection.ts';

const ex = (id: string, name = id) => ({ id, name }) as unknown as ExerciseOut;

test('a selected exercise in the fresh list is taken from it, without a fetch', async () => {
  const fetched: string[] = [];
  const out = await freshSelected(['a'], [ex('a', 'Renamed')], async (id) => {
    fetched.push(id);
    return null;
  });
  assert.equal(out.get('a')?.name, 'Renamed');
  assert.deepEqual(fetched, []);
});

test('a selected exercise outside the filtered list is fetched by id', async () => {
  const out = await freshSelected(['b'], [ex('a')], async (id) => ex(id, 'Fetched'));
  assert.equal(out.get('b')?.name, 'Fetched');
});

test('a failed fetch leaves no fresh copy', async () => {
  const out = await freshSelected(['b'], [], async () => null);
  assert.equal(out.has('b'), false);
});

test('withFresh replaces selected entries and keeps the order', () => {
  const prev = new Map([['a', ex('a')], ['b', ex('b')]]);
  const next = withFresh(prev, new Map([['b', ex('b', 'B2')]]));
  assert.deepEqual([...next.keys()], ['a', 'b']);
  assert.equal(next.get('b')?.name, 'B2');
});

test('withFresh does not bring back an entry deselected meanwhile', () => {
  const prev = new Map([['a', ex('a')]]);
  const next = withFresh(prev, new Map([['b', ex('b')]]));
  assert.deepEqual([...next.keys()], ['a']);
});

test('withFresh returns the same map when nothing changed', () => {
  const a = ex('a');
  const prev = new Map([['a', a]]);
  assert.equal(withFresh(prev, new Map([['a', a]])), prev);
});

test('refreshExercises swaps each item\'s exercise for its fresh copy', () => {
  const items = [{ k: 1, exercise: ex('a') }, { k: 2, exercise: ex('b') }];
  const next = refreshExercises(items, new Map([['a', ex('a', 'A2')]]));
  assert.equal(next[0].exercise.name, 'A2');
  assert.equal(next[0].k, 1);
  assert.equal(next[1], items[1]);
});

test('refreshExercises returns the same array when nothing changed', () => {
  const items = [{ exercise: ex('a') }];
  assert.equal(refreshExercises(items, new Map()), items);
});
