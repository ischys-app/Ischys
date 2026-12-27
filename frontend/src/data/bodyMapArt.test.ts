/** Run with: npm test — the muscle map's figure art covers every region and matches the tool's output. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { buildBodyMapSource } from '../../scripts/build-body-map.mjs';
import { MUSCLE_REGIONS } from '../domain/muscleMap.ts';
import { BODY_ART, BODY_VIEWBOX, FIGURES } from './bodyMap.ts';

const PATH = /^M[\d\s.,MCLZ-]+Z$/i;

test('there are two figures on a 100 x 212 canvas', () => {
  assert.deepEqual([...FIGURES], ['male', 'female']);
  assert.deepEqual(BODY_VIEWBOX, { width: 100, height: 212 });
});

for (const figure of FIGURES) {
  test(`${figure}: every region has a shape on some side`, () => {
    const art = BODY_ART[figure];
    const drawn = new Set([...art.front.shapes, ...art.back.shapes].map((s) => s.m));
    assert.deepEqual([...drawn].sort(), [...MUSCLE_REGIONS].sort());
  });

  test(`${figure}: every path is well formed`, () => {
    for (const side of [BODY_ART[figure].front, BODY_ART[figure].back]) {
      assert.match(side.outline, PATH);
      for (const s of side.shapes) assert.match(s.d, PATH, s.name);
    }
  });
}

test('both figures carry the same 22 shapes per side', () => {
  for (const side of ['front', 'back'] as const) {
    const names = (f: (typeof FIGURES)[number]) => BODY_ART[f][side].shapes.map((s) => s.name).sort();
    assert.equal(names('male').length, 22);
    assert.deepEqual(names('female'), names('male'));
  }
});

test('the generated module matches the tool output', () => {
  const onDisk = readFileSync(new URL('./bodyMap.generated.ts', import.meta.url), 'utf8');
  assert.equal(onDisk, buildBodyMapSource());
});
