/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calorieSource, parseIosMajor, type SourceEnv, type SourceProgress } from './calorieSource.ts';

const env26: SourceEnv = {
  platform: 'ios',
  iosMajor: 26,
  phoneSessionSupported: true,
  owner: true,
  healthWritable: true,
  watchAppInstalled: false,
};
const fresh: SourceProgress = { watchMetricsSeen: false, watchLaunch: 'pending', msSinceBegin: 0 };

test('not an active workout → none', () => assert.equal(calorieSource(false, env26, fresh), 'none'));

test('Watch metrics seen → watch, whatever else', () =>
  assert.equal(calorieSource(true, { ...env26, owner: true }, { ...fresh, watchMetricsSeen: true }), 'watch'));

test('another profile → estimate only', () => assert.equal(calorieSource(true, { ...env26, owner: false }, fresh), 'estimate'));

test('Android → estimate', () => assert.equal(calorieSource(true, { ...env26, platform: 'android' }, fresh), 'estimate'));

test('iOS 25 / unparsable / unsupported module / Health not writable → estimate', () => {
  for (const e of [{ iosMajor: 25 }, { iosMajor: null }, { phoneSessionSupported: false }, { healthWritable: false }])
    assert.equal(calorieSource(true, { ...env26, ...e }, fresh), 'estimate');
});

test('iOS 26, no Watch app → phone session at once', () => assert.equal(calorieSource(true, env26, fresh), 'phoneSession'));

test('Watch app installed: wait while launch is pending or launched and < 30 s', () => {
  const w = { ...env26, watchAppInstalled: true };
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'pending', msSinceBegin: 10 }), 'awaitWatch');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'launched', msSinceBegin: 29_999 }), 'awaitWatch');
});

test('Watch app installed but no metrics by 30 s, or launch failed/skipped → phone session', () => {
  const w = { ...env26, watchAppInstalled: true };
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'launched', msSinceBegin: 30_000 }), 'phoneSession');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'pending', msSinceBegin: 30_000 }), 'phoneSession');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'failed', msSinceBegin: 1 }), 'phoneSession');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'skipped', msSinceBegin: 1 }), 'phoneSession');
});

test('parseIosMajor', () => {
  assert.equal(parseIosMajor('26.1'), 26);
  assert.equal(parseIosMajor('18'), 18);
  assert.equal(parseIosMajor(26), 26);
  assert.equal(parseIosMajor('x'), null);
});
