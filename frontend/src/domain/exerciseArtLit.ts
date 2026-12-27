/**
 * Which muscle regions an exercise picture lights, decided from the exercise's
 * own muscles (so an edited exercise lights what it now says it works).
 *
 * Pure; node --test runs it.
 */
import { regionsFor, type MuscleRegion } from './muscleMap.ts';

export type RegionRole = 'main' | 'helper' | 'idle';

export type LitRegions = {
  /** Regions of the primary muscle. */
  main: ReadonlySet<MuscleRegion>;
  /** Regions of the secondary muscles that are not already main. */
  helper: ReadonlySet<MuscleRegion>;
};

export function litRegions(
  primary: string | null | undefined,
  secondary: readonly string[] | null | undefined,
): LitRegions {
  const main = new Set<MuscleRegion>(primary ? regionsFor(primary) : []);
  const helper = new Set<MuscleRegion>();
  for (const name of secondary ?? []) {
    for (const region of regionsFor(name)) {
      if (!main.has(region)) helper.add(region);
    }
  }
  return { main, helper };
}

export function roleOf(region: MuscleRegion, lit: LitRegions): RegionRole {
  if (lit.main.has(region)) return 'main';
  if (lit.helper.has(region)) return 'helper';
  return 'idle';
}
