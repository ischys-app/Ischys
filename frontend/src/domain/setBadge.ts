import type { SetType } from '../api/types.ts';

/**
 * A set's badge: the working-set number for a normal set, the type's letter
 * otherwise. The same glyph the row draws, for anything that names a set
 * ("SET 3").
 */
export function setBadge(sets: readonly { type: SetType }[], index: number): string {
  const type = sets[index]?.type ?? 'normal';
  if (type === 'warmup') return 'W';
  if (type === 'drop') return 'D';
  if (type === 'failure') return 'F';
  let working = 0;
  for (let i = 0; i <= index && i < sets.length; i++) if (sets[i].type === 'normal') working += 1;
  return String(working);
}
