/**
 * What a Lock Screen still is made from, as a short fingerprint: the picture's
 * tight box and the body and equipment of the frame it shows. The build writes
 * one per still; the test recomputes them, so a picture that was re-rendered
 * without re-running `build-widget-art.mjs` fails `npm test`.
 */
import { createHash } from 'node:crypto';

/** `frame` is 1-based, as in build-widget-art.mjs; a missing frame falls back to the first. */
export function stillFrame(art, frame) {
  return art?.frames[frame - 1] ?? art?.frames[0];
}

export function stillSource(art, frame) {
  const f = stillFrame(art, frame);
  return createHash('sha256')
    .update(JSON.stringify([art.tight, f.body, f.equipment || '']))
    .digest('hex')
    .slice(0, 16);
}
