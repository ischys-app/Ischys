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

/**
 * A frame's region paths joined into one path per role. Regions never overlap,
 * so the joined path fills the same pixels, and a picture costs at most three
 * paths for its muscles however many it lights: a list of pictures stays cheap.
 */
export function pathsByRole(
  regions: readonly (readonly [MuscleRegion, string])[],
  lit: LitRegions,
): Record<RegionRole, string> {
  const by: Record<RegionRole, string> = { main: '', helper: '', idle: '' };
  for (const [region, d] of regions) by[roleOf(region, lit)] += d;
  return by;
}
