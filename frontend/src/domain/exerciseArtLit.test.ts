import assert from 'node:assert/strict';
import { test } from 'node:test';

import { litRegions, pathsByRole, roleOf } from './exerciseArtLit.ts';
import { MUSCLE_REGIONS } from './muscleMap.ts';

test('primary lights main, secondary lights helper', () => {
  const lit = litRegions('Chest', ['Triceps', 'Front Delts']);
  assert.equal(roleOf('Chest', lit), 'main');
  assert.equal(roleOf('Triceps', lit), 'helper');
  assert.equal(roleOf('Front Delts', lit), 'helper');
  assert.equal(roleOf('Quads', lit), 'idle');
});

test('aliases resolve: Shoulders lights all three delt heads', () => {
  const lit = litRegions('Shoulders', []);
  for (const r of ['Front Delts', 'Side Delts', 'Rear Delts'] as const) {
    assert.equal(roleOf(r, lit), 'main');
  }
});

test('main wins over helper', () => {
  const lit = litRegions('Biceps', ['Brachialis']);
  assert.equal(roleOf('Biceps', lit), 'main');
  assert.equal(lit.helper.has('Biceps'), false);
});

test('no muscles: everything idle, nothing throws', () => {
  const lit = litRegions(null, undefined);
  for (const r of MUSCLE_REGIONS) assert.equal(roleOf(r, lit), 'idle');
});

test('unknown muscle name is ignored', () => {
  const lit = litRegions('Nonsense', ['Also']);
  assert.equal(lit.main.size, 0);
  assert.equal(lit.helper.size, 0);
});

test('a frame draws one path per role, however many regions it lights', () => {
  const regions: [string, string][] = [
    ['Chest', 'M1 1l2 0z'],
    ['Triceps', 'M3 3l2 0z'],
    ['Front Delts', 'M5 5l2 0z'],
    ['Quads', 'M7 7l2 0z'],
  ];
  const by = pathsByRole(regions as never, litRegions('Chest', ['Triceps', 'Front Delts']));
  assert.equal(by.main, 'M1 1l2 0z');
  assert.equal(by.helper, 'M3 3l2 0zM5 5l2 0z');
  assert.equal(by.idle, 'M7 7l2 0z');
});

test('a role with no region has an empty path', () => {
  const by = pathsByRole([['Quads', 'M7 7l2 0z']] as never, litRegions(null, []));
  assert.equal(by.main, '');
  assert.equal(by.helper, '');
  assert.equal(by.idle, 'M7 7l2 0z');
});
