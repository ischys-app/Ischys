/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  afterSessionSave,
  LOOKUP_ATTEMPTS,
  LOOKUP_RETRY_MS,
  phoneEntryWrite,
  sessionDisposition,
} from './phoneSessionFinish.ts';

test('the session saves only when the phone is the writer', () => {
  assert.equal(sessionDisposition({ phoneWrites: true }), 'save');
  assert.equal(sessionDisposition({ phoneWrites: false }), 'discard');
});

test('a saved session is the entry', () => assert.deepEqual(afterSessionSave('U1', null), { kind: 'session', uuid: 'U1' }));

test('nil/nil from finishWorkout but Health now has an entry: that is the entry, no second write', () =>
  assert.deepEqual(afterSessionSave(null, { uuid: 'U2', writer: 'phone' }), { kind: 'found', uuid: 'U2', writer: 'phone' }));

test('nothing saved and nothing found: fall back to the plain write', () =>
  assert.deepEqual(afterSessionSave(null, null), { kind: 'write' }));

type Look = { status: 'found'; found: { uuid: string; writer: 'phone' | 'watch' } } | { status: 'none' } | { status: 'failed' };

function fakes(o: { totals?: unknown; sessionUuid?: string | null; looks?: Look[] }) {
  const calls: string[] = [];
  const looks = [...(o.looks ?? [])];
  const waits: number[] = [];
  return {
    calls,
    waits,
    deps: {
      phoneTotals: o.totals === undefined ? null : Promise.resolve(o.totals),
      savePhoneSession: async () => {
        calls.push('savePhoneSession');
        return o.sessionUuid ?? null;
      },
      lookup: async (): Promise<Look> => {
        calls.push('lookup');
        return looks.shift() ?? { status: 'failed' };
      },
      saveWorkout: async (afterSession: boolean) => {
        calls.push(afterSession ? 'saveWorkout(afterSession)' : 'saveWorkout');
        return { saved: true, uuid: 'PLAIN' };
      },
      wait: async (ms: number) => {
        waits.push(ms);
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
  const f = fakes({ totals: { kcal: 10 }, sessionUuid: null, looks: [{ status: 'found', found: { uuid: 'U2', writer: 'phone' } }] });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['savePhoneSession', 'lookup']);
  assert.deepEqual(r, { found: { uuid: 'U2', writer: 'phone' }, phoneSaved: null, sessionSettled: true });
});

test('session save gave nothing and Health answers it has nothing: exactly one fallback write', async () => {
  const f = fakes({ totals: { kcal: 10 }, sessionUuid: null, looks: [{ status: 'none' }] });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['savePhoneSession', 'lookup', 'saveWorkout(afterSession)']);
  assert.deepEqual(r, { found: null, phoneSaved: { saved: true, uuid: 'PLAIN' }, sessionSettled: true });
});

test('Health cannot answer (locked): no write until it can; then it decides', async () => {
  const f = fakes({
    totals: { kcal: 10 },
    sessionUuid: null,
    looks: [{ status: 'failed' }, { status: 'failed' }, { status: 'found', found: { uuid: 'U4', writer: 'phone' } }],
  });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['savePhoneSession', 'lookup', 'lookup', 'lookup']);
  assert.deepEqual(f.waits, [LOOKUP_RETRY_MS, LOOKUP_RETRY_MS]);
  assert.deepEqual(r.found, { uuid: 'U4', writer: 'phone' });
  assert.equal(r.phoneSaved, null);
});

test('Health never answers: no write at all rather than a possible second entry', async () => {
  const f = fakes({ totals: { kcal: 10 }, sessionUuid: null, looks: [] });
  const r = await phoneEntryWrite(f.deps);
  assert.equal(f.calls.filter((c) => c === 'lookup').length, LOOKUP_ATTEMPTS);
  assert.ok(!f.calls.some((c) => c.startsWith('saveWorkout')));
  assert.deepEqual(r, { found: null, phoneSaved: null, sessionSettled: true });
});

test('a session whose stop gave no totals is not saved (left to the discard); the plain write stands in with the full value', async () => {
  // The discarded session leaves nothing in Health, so the entry must carry
  // the whole best-known energy, not only the estimate top-up (0 when measured).
  const f = fakes({ totals: null });
  const r = await phoneEntryWrite(f.deps);
  assert.deepEqual(f.calls, ['saveWorkout']);
  assert.deepEqual(r, { found: null, phoneSaved: { saved: true, uuid: 'PLAIN' }, sessionSettled: false });
});

test('a session whose stop rejected: one plain write with the full value, no session save, no lookup', async () => {
  const calls: string[] = [];
  const r = await phoneEntryWrite({
    phoneTotals: Promise.reject(new Error('stop failed')),
    savePhoneSession: async () => {
      calls.push('savePhoneSession');
      return 'S';
    },
    lookup: async () => {
      calls.push('lookup');
      return { status: 'none' } as const;
    },
    saveWorkout: async (afterSession: boolean) => {
      calls.push(afterSession ? 'saveWorkout(afterSession)' : 'saveWorkout');
      return { saved: true, uuid: 'PLAIN' };
    },
    wait: async () => {},
  });
  assert.deepEqual(calls, ['saveWorkout']);
  assert.equal(r.sessionSettled, false);
});

test('a failing save, lookup or write never throws and never writes twice', async () => {
  const calls: string[] = [];
  const r = await phoneEntryWrite({
    phoneTotals: Promise.resolve({ kcal: 1 }),
    savePhoneSession: async () => {
      calls.push('savePhoneSession');
      throw new Error('y');
    },
    lookup: async () => {
      calls.push('lookup');
      throw new Error('z');
    },
    saveWorkout: async () => {
      calls.push('saveWorkout');
      throw new Error('w');
    },
    wait: async () => {},
  });
  assert.ok(!calls.includes('saveWorkout'), 'a lookup that throws is "could not ask", not "none"');
  assert.deepEqual(r, { found: null, phoneSaved: null, sessionSettled: true });
});
