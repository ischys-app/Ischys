import { test } from 'node:test';
import assert from 'node:assert/strict';

import { changeForSet, changesForExercise, currentOneRm, formatDay, parseDay, type LiftedSet, type OneRmEntry } from './testedOneRm.ts';

const manual = (kg: number, at: number): OneRmEntry => ({
  id: `m${at}`,
  exerciseId: 'bench',
  at,
  kg,
  source: 'manual',
  setId: null,
  reps: null,
});
const set = (p: Partial<LiftedSet>): LiftedSet => ({
  setId: 's1',
  exerciseId: 'bench',
  kg: 182.5,
  reps: 1,
  done: true,
  warmup: false,
  at: 5000,
  ...p,
});

test('current 1RM is the newest entry, even when set lower by hand', () => {
  assert.equal(currentOneRm([manual(180, 1000), manual(170, 2000)])?.kg, 170);
  assert.equal(currentOneRm([]), null);
});

test('a heavier done single becomes the new 1RM', () => {
  const c = changeForSet([manual(180, 1000)], set({}));
  assert.equal(c.kind, 'add');
  assert.equal(c.kind === 'add' && c.entry.kg, 182.5);
  assert.equal(c.kind === 'add' && c.entry.reps, 1);
});

test('a heavier triple counts too; equal, lighter, warm-up, unticked, bodyweight do not', () => {
  assert.equal(changeForSet([manual(180, 1000)], set({ reps: 3 })).kind, 'add');
  assert.equal(changeForSet([manual(180, 1000)], set({ kg: 180 })).kind, 'none');
  assert.equal(changeForSet([manual(180, 1000)], set({ kg: 170 })).kind, 'none');
  assert.equal(changeForSet([manual(180, 1000)], set({ warmup: true })).kind, 'none');
  assert.equal(changeForSet([manual(180, 1000)], set({ done: false })).kind, 'none');
  assert.equal(changeForSet([manual(180, 1000)], set({ kg: null })).kind, 'none');
  assert.equal(changeForSet([manual(180, 1000)], set({ reps: 0 })).kind, 'none');
  // no 1RM yet: the first working set sets it
  assert.equal(changeForSet([], set({ kg: 100, reps: 5 })).kind, 'add');
});

test('editing or unticking the set updates or removes its entry', () => {
  const mine: OneRmEntry = { id: 'l1', exerciseId: 'bench', at: 5000, kg: 182.5, source: 'lift', setId: 's1', reps: 1 };
  const entries = [manual(180, 1000), mine];
  assert.deepEqual(changeForSet(entries, set({})), { kind: 'none' });
  assert.deepEqual(changeForSet(entries, set({ kg: 185 })), { kind: 'update', id: 'l1', kg: 185, reps: 1 });
  assert.deepEqual(changeForSet(entries, set({ done: false })), { kind: 'remove', id: 'l1' });
  assert.deepEqual(changeForSet(entries, set({ kg: 175 })), { kind: 'remove', id: 'l1' });
});

test('ramping up in one workout gives one new 1RM, the heaviest', () => {
  const sets = [
    set({ setId: 'a', kg: 175, reps: 2 }),
    set({ setId: 'b', kg: 182.5, reps: 1 }),
    set({ setId: 'c', kg: 185, reps: 0, done: false }),
  ];
  const changes = changesForExercise([manual(180, 1000)], sets);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].kind === 'add' && changes[0].entry.setId, 'b');
  // a later, heavier set of the same workout takes over the entry
  const entries: OneRmEntry[] = [
    manual(180, 1000),
    { id: 'l1', exerciseId: 'bench', at: 5000, kg: 182.5, source: 'lift', setId: 'b', reps: 1 },
  ];
  const next = changesForExercise(entries, [...sets.slice(0, 2), set({ setId: 'c', kg: 185, reps: 1 })]);
  assert.deepEqual(
    next.map((c) => c.kind),
    ['remove', 'add'],
  );
});

test('parseDay / formatDay round-trip, bad dates rejected', () => {
  const ms = parseDay('2026-11-14');
  assert.ok(ms);
  assert.equal(formatDay(ms), '2026-11-14');
  assert.equal(parseDay('2026-02-30'), null);
  assert.equal(parseDay('14/11/2026'), null);
});
