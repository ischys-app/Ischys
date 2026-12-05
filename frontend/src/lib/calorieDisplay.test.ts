/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calColumnFlex, formatKcal, showCalColumn, showSetBodyweightLink } from './calorieDisplay.ts';

test('formatKcal floors and never groups', () => {
  assert.equal(formatKcal(123.9), '123');
  assert.equal(formatKcal(1234.2), '1234');
  assert.equal(formatKcal(0.4), '0');
});

test('CAL widens to flex 1 only when HR and est. show together', () => {
  assert.equal(calColumnFlex(true, true), 1);
  assert.equal(calColumnFlex(true, false), 0.85);
  assert.equal(calColumnFlex(false, true), 0.85);
  assert.equal(calColumnFlex(false, false), 0.85);
});

test('bodyweight link: only just finished, no calories, no bodyweight', () => {
  assert.equal(showSetBodyweightLink({ activeKcal: null, justFinished: true, bodyweightKg: null }), true);
  assert.equal(showSetBodyweightLink({ activeKcal: undefined, justFinished: true, bodyweightKg: null }), true);
  assert.equal(showSetBodyweightLink({ activeKcal: null, justFinished: false, bodyweightKg: null }), false);
  assert.equal(showSetBodyweightLink({ activeKcal: 200, justFinished: true, bodyweightKg: null }), false);
  assert.equal(showSetBodyweightLink({ activeKcal: null, justFinished: true, bodyweightKg: 80 }), false);
});

test('the CAL column waits for the first whole kcal, never showing 0', () => {
  assert.equal(showCalColumn(null), false);
  assert.equal(showCalColumn(undefined), false);
  assert.equal(showCalColumn(0), false);
  assert.equal(showCalColumn(0.9), false);
  assert.equal(showCalColumn(1), true);
  assert.equal(showCalColumn(240.5), true);
});
