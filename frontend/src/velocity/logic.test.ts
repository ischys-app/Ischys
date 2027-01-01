import { test } from 'node:test';
import assert from 'node:assert/strict';

import { keptCount, repRows, summarize as summarizeReps, toggleExcluded, velocityStopHit as stopHit } from './logic.ts';

const mk = (meanVelocity: number, i: number) => ({
  deviceRepId: i,
  repNumber: i + 1,
  meanVelocity,
  peakVelocity: meanVelocity * 1.6,
  romMm: 540,
  peakHeight: 300,
  duration: 900,
  at: 1_000_000 + i * 3000,
});

test('a thrown-out setup rep stops counting everywhere, and comes back', () => {
  // getting into position registered a slow 0.21 first
  const reps = [0.21, 0.62, 0.58, 0.51].map(mk);
  assert.equal(summarizeReps(reps)?.lossPct, 18);
  const out = toggleExcluded(reps, 0);
  assert.equal(out[0].excluded, true);
  assert.equal(keptCount(out), 3);
  assert.equal(summarizeReps(out)?.first, 0.62);
  assert.equal(stopHit(out, { mode: 'floor', floor: 0.3, endSet: false }), null);
  const back = toggleExcluded(out, 0);
  assert.equal(keptCount(back), 4);
  assert.equal(back[0].excluded, false);
});

test('repRows: per-rep table with loss vs the fastest counted rep', () => {
  const reps = toggleExcluded([0.2, 0.62, 0.58, 0.47].map(mk), 0);
  const rows = repRows(reps);
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.map((r) => [r.n, r.excluded, r.lossPct, r.atSec, r.romCm, r.pkhPct]),
    [
      [1, true, null, 0, 54, 56],
      [2, false, null, 3, 54, 56],
      [3, false, 6, 6, 54, 56],
      [4, false, 24, 9, 54, 56],
    ],
  );
});

import {
  addRep,
  detailLine,
  isValidRep,
  lossBand,
  secondsToClose,
  shouldClose,
  summarize,
  summaryLine,
  parseVelocityStop,
  velocityStopHit,
  type VelocityRep,
} from './logic.ts';
import { displayName, parseDeviceInfo, parseRepPacket } from './protocol.ts';

const rep = (id: number, v: number, at = 0, romMm = 540): VelocityRep => ({
  deviceRepId: id,
  repNumber: id,
  meanVelocity: v,
  peakVelocity: v + 0.2,
  romMm,
  peakHeight: 0,
  duration: 0,
  at,
});

/** Little-endian uint16 words as base64, the way the sensor sends them. */
const packet = (words: number[]): string => {
  const bytes = new Uint8Array(words.length * 2);
  words.forEach((w, i) => {
    bytes[i * 2] = w & 0xff;
    bytes[i * 2 + 1] = w >> 8;
  });
  return btoa(String.fromCharCode(...bytes));
};

test('summarize: RepOne extras (average, peak-end, peak, PKH) and invalid reps skipped', () => {
  const reps = [
    { ...rep(1, 0.6), peakHeight: 324 }, // 60% of 540
    { ...rep(2, 0.5), peakHeight: 270 }, // 50%
    { ...rep(3, 0.45), peakHeight: 297 }, // 55%
    rep(4, 0.52),
    rep(5, 12), // misread, ignored
  ];
  const s = summarize(reps);
  assert.ok(s);
  assert.equal(s.best, 0.6);
  assert.equal(s.average, 0.52);
  assert.equal(s.peakEnd, 0.49); // (0.52 + 0.45) / 2
  assert.equal(s.peakVelocity, 0.8);
  assert.equal(s.pkhPct, 55);
  assert.equal(detailLine(s), 'avg 0.52 · peak-end 0.49 · peak 0.80 · PKH 55%');
  assert.equal(isValidRep(rep(9, 0)), false);
});

test('velocityStopHit: % loss from the fastest rep', () => {
  const cfg = { mode: 'loss', lossPct: 20, endSet: false } as const;
  assert.equal(velocityStopHit([rep(1, 0.6)], cfg), null);
  assert.equal(velocityStopHit([rep(1, 0.6), rep(2, 0.62), rep(3, 0.5)], cfg), null); // 19%
  assert.equal(velocityStopHit([rep(1, 0.6), rep(2, 0.62), rep(3, 0.49)], cfg), '21% velocity loss (limit 20%)');
  assert.equal(velocityStopHit([rep(1, 0.6), rep(2, 12)], cfg), null); // misread ignored
});

test('velocityStopHit: floor, and off', () => {
  const floor = { mode: 'floor', floor: 0.3, endSet: true } as const;
  assert.equal(velocityStopHit([rep(1, 0.35)], floor), null);
  assert.equal(velocityStopHit([rep(1, 0.35), rep(2, 0.28)], floor), 'Rep 2 at 0.28 m/s, under 0.30');
  assert.equal(velocityStopHit([rep(1, 0.1)], { mode: 'off', endSet: false }), null);
});

test('parseVelocityStop falls back to off', () => {
  assert.deepEqual(parseVelocityStop('{"mode":"loss","lossPct":25,"endSet":true}'), { mode: 'loss', lossPct: 25, endSet: true });
  assert.deepEqual(parseVelocityStop('{"mode":"floor","floor":0.3}'), { mode: 'floor', floor: 0.3, endSet: false });
  assert.deepEqual(parseVelocityStop('{"mode":"loss","lossPct":500}'), { mode: 'off', endSet: false });
  assert.deepEqual(parseVelocityStop('garbage'), { mode: 'off', endSet: false });
  assert.deepEqual(parseVelocityStop(null), { mode: 'off', endSet: false });
});

test('parseRepPacket converts mm/s to m/s and keeps the ROM in mm', () => {
  const r = parseRepPacket(packet([7, 3, 520, 610, 980, 1200, 850]));
  assert.deepEqual(r, {
    deviceRepId: 7,
    repNumber: 3,
    meanVelocity: 0.52,
    romMm: 610,
    peakVelocity: 0.98,
    peakHeight: 1200,
    duration: 850,
  });
});

test('parseDeviceInfo reads the format version and firmware', () => {
  assert.deepEqual(parseDeviceInfo(packet([2, 1, 4, 9])), { formatVersion: 2, firmware: '1.4.9' });
});

test('displayName adds a # before the sensor id', () => {
  assert.equal(displayName('RepOne AB12'), 'RepOne #AB12');
  assert.equal(displayName(null), 'Unknown device');
});

test('summarize: best, loss from best to last, average ROM in cm', () => {
  const s = summarize([rep(1, 0.6), rep(2, 0.55), rep(3, 0.45)]);
  assert.ok(s);
  assert.equal(s.best, 0.6);
  assert.equal(s.last, 0.45);
  assert.equal(s.lossPct, 25);
  assert.equal(s.romCm, 54);
  assert.equal(summaryLine(s), '0.60 m/s · 54 cm · 25% loss');
});

test('summarize: one rep has no loss, no reps is null', () => {
  assert.equal(summarize([rep(1, 0.5)])?.lossPct, null);
  assert.equal(summarize([]), null);
  assert.equal(summarize(undefined), null);
});

test('lossBand thresholds', () => {
  assert.equal(lossBand(null), 'fresh');
  assert.equal(lossBand(9), 'fresh');
  assert.equal(lossBand(10), 'working');
  assert.equal(lossBand(20), 'grinding');
});

test('addRep ignores a rep the sensor resent', () => {
  const list = addRep([rep(1, 0.5)], rep(1, 0.5));
  assert.equal(list.length, 1);
  assert.equal(addRep(list, rep(2, 0.4)).length, 2);
});

test('shouldClose after the timeout since the last rep, never when off or empty', () => {
  const reps = [rep(1, 0.5, 1000), rep(2, 0.4, 5000)];
  assert.equal(shouldClose(reps, 30, 34_999), false);
  assert.equal(shouldClose(reps, 30, 35_000), true);
  assert.equal(shouldClose(reps, 0, 999_999), false);
  assert.equal(shouldClose([], 30, 999_999), false);
});

test('secondsToClose counts down and stops at zero', () => {
  const reps = [rep(1, 0.5, 0)];
  assert.equal(secondsToClose(reps, 30, 10_000), 20);
  assert.equal(secondsToClose(reps, 30, 60_000), 0);
  assert.equal(secondsToClose(reps, 0, 0), null);
});
