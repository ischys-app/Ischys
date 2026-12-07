/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { WorkoutSummaryOut } from '../api/types.ts';
import { dropSummariesForExercises, getSummary, saveSummary } from './summaryCache.ts';

function summary(exerciseIds: string[], prIds: string[] = []): WorkoutSummaryOut {
  return {
    workout: { exercises: exerciseIds.map((id) => ({ exercise: { id } })) },
    prs: prIds.map((id) => ({ exercise_id: id, exercise_name: id })),
    volume_by_muscle: [],
  } as unknown as WorkoutSummaryOut;
}

test('a summary that logged a changed exercise is dropped', () => {
  saveSummary('w1', summary(['a', 'b']));
  dropSummariesForExercises(['b']);
  assert.equal(getSummary('w1'), null);
});

test('a summary whose records name a changed exercise is dropped', () => {
  saveSummary('w2', summary(['a'], ['gone']));
  dropSummariesForExercises(['gone']);
  assert.equal(getSummary('w2'), null);
});

test('a summary that never touched the exercise is kept', () => {
  const s = summary(['a'], ['a']);
  saveSummary('w3', s);
  dropSummariesForExercises(['z']);
  assert.equal(getSummary('w3'), s);
});
