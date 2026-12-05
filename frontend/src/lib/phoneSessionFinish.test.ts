/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { afterSessionSave, phoneEntryWrite, sessionDisposition } from './phoneSessionFinish.ts';

test('the session saves only when the phone is the writer', () => {
  assert.equal(sessionDisposition({ phoneWrites: true }), 'save');
  assert.equal(sessionDisposition({ phoneWrites: false }), 'discard');
});

test('a saved session is the entry', () => assert.deepEqual(afterSessionSave('U1', null), { kind: 'session', uuid: 'U1' }));

test('nil/nil from finishWorkout but Health now has an entry: that is the entry, no second write', () =>
  assert.deepEqual(afterSessionSave(null, { uuid: 'U2', writer: 'phone' }), { kind: 'found', uuid: 'U2', writer: 'phone' }));

test('nothing saved and nothing found: fall back to the plain write', () =>
  assert.deepEqual(afterSessionSave(null, null), { kind: 'write' }));

function fakes(o: { totals?: unknown; sessionUuid?: string | null; found?: { uuid: string; writer: 'phone' | 'watch' } | null }) {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      phoneTotals: o.totals === undefined ? null : Promise.resolve(o.totals),
      savePhoneSession: async () => {
        calls.push('savePhoneSession');
        return o.sessionUuid ?? null;
      },
      findWorkout: async () => {
        calls.push('findWorkout');
        return o.found ?? null;
      },
      saveWorkout: async () => {
        calls.push('saveWorkout');
        return { saved: true, uuid: 'PLAIN' };
      },
    },
  };
}

test('no phone session: the plain write, as before', async () => {
  const f = fakes({});
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['saveWorkout']);
  assert.deepEqual(r, { found: null, phoneSaved: { saved: true, uuid: 'PLAIN' }, sessionSettled: false });
});

test('a phone session that saves is the one entry: no plain write, no lookup', async () => {
  const f = fakes({ totals: { kcal: 10 }, sessionUuid: 'S1' });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['savePhoneSession']);
  assert.deepEqual(r, { found: null, phoneSaved: { saved: true, uuid: 'S1' }, sessionSettled: true });
});

test('session save gave nothing but Health has the entry (iOS 26.4 nil/nil): found, no second write', async () => {
  const f = fakes({ totals: { kcal: 10 }, sessionUuid: null, found: { uuid: 'U2', writer: 'phone' } });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['savePhoneSession', 'findWorkout']);
  assert.deepEqual(r, { found: { uuid: 'U2', writer: 'phone' }, phoneSaved: null, sessionSettled: true });
});

test('session save gave nothing and Health has nothing: exactly one plain write', async () => {
  const f = fakes({ totals: { kcal: 10 }, sessionUuid: null, found: null });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['savePhoneSession', 'findWorkout', 'saveWorkout']);
  assert.deepEqual(r, { found: null, phoneSaved: { saved: true, uuid: 'PLAIN' }, sessionSettled: true });
});

test('a session whose stop gave no totals is not saved (left to the discard); the plain write stands in', async () => {
  const f = fakes({ totals: null });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['saveWorkout']);
  assert.equal(r.sessionSettled, false);
});

test('a failing save or lookup never throws and never writes twice', async () => {
  const calls: string[] = [];
  const r = await phoneEntryWrite({
    phoneTotals: Promise.reject(new Error('x')),
    savePhoneSession: async () => {
      calls.push('savePhoneSession');
      throw new Error('y');
    },
    findWorkout: async () => {
      calls.push('findWorkout');
      throw new Error('z');
    },
    saveWorkout: async () => {
      calls.push('saveWorkout');
      throw new Error('w');
    },
  });
  assert.deepEqual(calls, ['saveWorkout']);
  assert.deepEqual(r, { found: null, phoneSaved: null, sessionSettled: false });
});

test('a session save that throws still looks in Health before the one fallback write', async () => {
  const calls: string[] = [];
  const r = await phoneEntryWrite({
    phoneTotals: Promise.resolve({ kcal: 1 }),
    savePhoneSession: async () => {
      calls.push('savePhoneSession');
      throw new Error('y');
    },
    findWorkout: async () => {
      calls.push('findWorkout');
      return { uuid: 'U3', writer: 'phone' as const };
    },
    saveWorkout: async () => {
      calls.push('saveWorkout');
      return { saved: true, uuid: 'PLAIN' };
    },
  });
  assert.deepEqual(calls, ['savePhoneSession', 'findWorkout']);
  assert.deepEqual(r.found, { uuid: 'U3', writer: 'phone' });
});
