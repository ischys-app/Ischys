/**
 * The body diagram's artwork (#66, redrawn for #192).
 *
 * Made for this project: the muscle outlines are authored in tools/muscle-map
 * and projected onto a CC0 base body, so the art ships under the repo's own
 * licence — unlike the exercise line art, which is CC BY-SA and carries
 * attribution.
 *
 * Each region is one or more paths rather than one big path, because a region
 * has to be filled and tapped independently: lighting up muscle by muscle is
 * the entire point of the screen.
 *
 * Only one half of the body is stored. The other half is the same shapes
 * mirrored about the centre line (x = 50).
 */
import { BODY_ART_DATA } from './bodyMap.generated.ts';

export type Figure = 'male' | 'female';
export const FIGURES: readonly Figure[] = ['male', 'female'];

export const BODY_VIEWBOX = { width: 100, height: 212 } as const;

export type BodyShape = {
  /** Region key, matching `MUSCLE_REGIONS` in domain/muscleMap. */
  m: string;
  /** The muscle this path draws; several names can share one region. */
  name: string;
  d: string;
};

/** One view of one figure: the whole silhouette, and one half's muscle shapes. */
export type BodySide = { outline: string; shapes: readonly BodyShape[] };

export const BODY_ART: Record<Figure, { front: BodySide; back: BodySide }> = BODY_ART_DATA;
