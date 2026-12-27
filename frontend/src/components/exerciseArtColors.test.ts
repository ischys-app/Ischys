import assert from 'node:assert/strict';
import { test } from 'node:test';

import { artColors } from './exerciseArtColors.ts';

const DARK = { bg: '#0A0A0B', surface2: '#17171A', surface3: '#212127', text2: '#97979E', text3: '#5B5B63' };
const LIGHT = { bg: '#F4F4F5', surface2: '#EBEBEE', surface3: '#E1E1E6', text2: '#55555D', text3: '#6E6E76' };
const DARK_EMBER = { ...DARK, accent: '#FF4A1C' };
const DARK_LIME = { ...DARK, accent: '#C6F135' };
const DARK_MONO = { ...DARK, accent: '#F4F4F5' };
const LIGHT_MONO = { ...LIGHT, accent: '#0A0A0B' };

test('main is the accent itself', () => {
  assert.equal(artColors(DARK_EMBER).main, DARK_EMBER.accent);
});

test('body and equipment are the design tokens', () => {
  const k = artColors(DARK_EMBER);
  assert.equal(k.body, DARK.text3);
  assert.equal(k.equipment, DARK.text2);
});

test('helper is the accent at 45% over the body, idle is text2 at 28% over the body', () => {
  const k = artColors(DARK_EMBER);
  assert.equal(k.helper, '#a55343');
  assert.equal(k.idle, '#6c6c74');
});

test('helper differs from main and from idle', () => {
  const k = artColors(DARK_EMBER);
  assert.notEqual(k.helper, k.main);
  assert.notEqual(k.helper, k.idle);
});

test('achromatic palette: main, helper, idle and body are four different colours, dark and light', () => {
  for (const c of [DARK_MONO, LIGHT_MONO]) {
    const k = artColors(c);
    assert.equal(new Set([k.main, k.helper, k.idle, k.body]).size, 4);
  }
});

test('changing the accent changes main and helper, nothing else', () => {
  const a = artColors(DARK_EMBER);
  const b = artColors(DARK_LIME);
  assert.notEqual(a.main, b.main);
  assert.notEqual(a.helper, b.helper);
  assert.equal(a.body, b.body);
  assert.equal(a.equipment, b.equipment);
  assert.equal(a.idle, b.idle);
});

test('equipment has a darker second tone, apart from the equipment and the body, dark and light', () => {
  for (const c of [DARK_EMBER, { ...LIGHT, accent: '#D9380B' }, DARK_MONO, LIGHT_MONO]) {
    const k = artColors(c);
    assert.equal(new Set([k.equipment, k.equipmentShade, k.body]).size, 3);
  }
  assert.equal(artColors(DARK_EMBER).equipmentShade, '#707075');
  assert.equal(artColors(DARK_EMBER).equipmentShade, artColors(DARK_LIME).equipmentShade);
});

const luma = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('equipment is clearly lighter than the body in both appearances, its shade between the two', () => {
  for (const c of [DARK_EMBER, { ...LIGHT, accent: '#D9380B' }, LIGHT_MONO]) {
    const k = artColors(c);
    assert.ok(luma(k.equipment) - luma(k.body) >= 55, `${k.equipment} over ${k.body}`);
    assert.ok(luma(k.equipmentShade) < luma(k.equipment) && luma(k.equipmentShade) > luma(k.body));
  }
  const light = artColors({ ...LIGHT, accent: '#D9380B' });
  assert.equal(light.equipment, '#b1b1b6');
  assert.equal(light.equipmentShade, '#94949a');
  assert.equal(light.body, LIGHT.text3);
});
