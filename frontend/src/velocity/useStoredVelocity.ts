/**
 * Loads stored reps and videos for sets on a read-only screen (workout summary,
 * exercise history) into the velocity store, so `<SetVelocityLine>` can show them.
 */
import { useEffect } from 'react';

import { loadForSets } from './data';
import { velocityStore } from './state';

export function useStoredVelocity(setIds: readonly string[]): void {
  const key = [...setIds].filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!key) return;
    try {
      const loaded = loadForSets(key.split(','));
      velocityStore.set((s) => ({
        // what is already in memory (a workout still open) is newer
        reps: { ...loaded.reps, ...s.reps },
        videos: { ...loaded.videos, ...s.videos },
      }));
    } catch {
      // no velocity data is not a reason to break the screen
    }
  }, [key]);
}
