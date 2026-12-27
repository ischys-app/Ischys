import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setBadge } from './setBadge.ts';
import type { SetType } from '../api/types.ts';

test('normal sets are numbered among working sets; other types show their letter', () => {
  const types: SetType[] = ['warmup', 'normal', 'normal', 'drop', 'normal', 'failure'];
  const sets = types.map((type) => ({ type }));
  assert.deepEqual(sets.map((_, i) => setBadge(sets, i)), ['W', '1', '2', 'D', '3', 'F']);
});
