/**
 * A minimal external store (Ischys keeps its dependencies light, so no zustand):
 * `get`, `set` with a patch, `subscribe`, and a React hook with a selector.
 */
import { useSyncExternalStore } from 'react';

export type TinyStore<T> = {
  get: () => T;
  set: (patch: Partial<T> | ((s: T) => Partial<T>)) => void;
  subscribe: (fn: () => void) => () => void;
  use: <R>(select: (s: T) => R) => R;
};

export function createStore<T extends object>(initial: T): TinyStore<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  const get = () => state;
  const set: TinyStore<T>['set'] = (patch) => {
    const p = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...p };
    listeners.forEach((l) => l());
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  // The selector must return a stable value (a field, not a fresh object).
  const use = <R,>(select: (s: T) => R): R => useSyncExternalStore(subscribe, () => select(state));
  return { get, set, subscribe, use };
}
