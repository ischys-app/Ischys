import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { runProfileSwitchHooks } from './activeProfile.ts';
import { getBodyFigure, loadBodyFigure, setBodyFigureLocal, subscribeBodyFigure } from './bodyFigure.ts';

beforeEach(() => setBodyFigureLocal('male'));

test('the figure is male until something says otherwise', () => {
  assert.equal(getBodyFigure(), 'male');
});

test('setting the figure tells every subscriber once', () => {
  let a = 0;
  let b = 0;
  const offA = subscribeBodyFigure(() => (a += 1));
  const offB = subscribeBodyFigure(() => (b += 1));
  setBodyFigureLocal('female');
  assert.equal(getBodyFigure(), 'female');
  assert.deepEqual([a, b], [1, 1]);
  offA();
  offB();
});

test('setting the same figure tells nobody', () => {
  let n = 0;
  const off = subscribeBodyFigure(() => (n += 1));
  setBodyFigureLocal('male');
  assert.equal(n, 0);
  off();
});

test('an unsubscribed listener hears nothing more', () => {
  let n = 0;
  const off = subscribeBodyFigure(() => (n += 1));
  off();
  setBodyFigureLocal('female');
  assert.equal(n, 0);
});

test('loading reads the setting', async () => {
  await loadBodyFigure(async () => ({ body_figure: 'female' }));
  assert.equal(getBodyFigure(), 'female');
});

test('a failed load keeps the figure and does not throw', async () => {
  setBodyFigureLocal('female');
  await loadBodyFigure(async () => {
    throw new Error('no database');
  });
  assert.equal(getBodyFigure(), 'female');
});

test('a value that is not a figure is ignored', () => {
  setBodyFigureLocal('robot' as never);
  assert.equal(getBodyFigure(), 'male');
});

test('a profile switch goes back to the default until the new profile is read', () => {
  setBodyFigureLocal('female');
  runProfileSwitchHooks();
  assert.equal(getBodyFigure(), 'male');
});
