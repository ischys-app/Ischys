/**
 * The body figure setting (male or female), for everything that draws a body:
 * the muscle map and the exercise pictures.
 *
 * It lives in the settings row and reading that is async, so, as
 * lib/effortMode.ts does for its setting, it is cached here: primed when
 * settings are applied at startup and on a profile switch, updated the moment
 * the Muscles screen changes it, and handed to components synchronously. A
 * list of exercise pictures therefore changes figure at once, without a
 * remount.
 *
 * 'male', the default, until the first read lands.
 */
import { useSyncExternalStore } from 'react';

import { onProfileSwitch } from './activeProfile.ts';

export type Figure = 'male' | 'female';

let current: Figure = 'male';
const listeners = new Set<() => void>();

export function getBodyFigure(): Figure {
  return current;
}

/** Record the figure and tell every subscriber. Saving it is the caller's job. */
export function setBodyFigureLocal(figure: Figure): void {
  if (figure !== 'male' && figure !== 'female') return;
  if (figure === current) return;
  current = figure;
  listeners.forEach((l) => l());
}

export function subscribeBodyFigure(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads the setting through `read`. A failed read keeps what is cached. */
export async function loadBodyFigure(read: () => Promise<{ body_figure: Figure }>): Promise<void> {
  try {
    setBodyFigureLocal((await read()).body_figure);
  } catch {
    // Keep what we had.
  }
}

// The figure is the profile's (#117): the default until the new profile's
// settings are applied (db/bootstrap applySettings, during the switch).
onProfileSwitch(() => setBodyFigureLocal('male'));

/** The figure, live. */
export function useBodyFigure(): Figure {
  return useSyncExternalStore(subscribeBodyFigure, getBodyFigure, getBodyFigure);
}
