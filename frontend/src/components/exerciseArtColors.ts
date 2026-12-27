/**
 * Colours of an exercise picture's layers, from the live theme (design handoff
 * "Exercise art", Layers and colours). Pure, so node --test can run it.
 *
 * Lit muscles use the accent on purpose: an owner-requested exception to "one
 * accent action per screen". The translucent layers of the design are resolved
 * to solid colours here, so the picture draws without per-path opacity.
 */

/** How strongly a helper muscle shows the accent over the body. */
const HELPER_STRENGTH = 0.45;
/** How strongly an idle muscle shows over the body. */
const IDLE_STRENGTH = 0.28;

type ThemeColors = {
  accent: string;
  bg: string;
  surface2: string;
  surface3: string;
  text2: string;
  text3: string;
};

export type ArtColors = {
  body: string;
  equipment: string;
  idle: string;
  helper: string;
  main: string;
};

function channels(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

/** `top` at `alpha` over `under`, as a solid hex colour. */
function over(top: string, under: string, alpha: number): string {
  const t = channels(top);
  const u = channels(under);
  const mix = t.map((v, i) => Math.round(v * alpha + u[i] * (1 - alpha)));
  return `#${mix.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function artColors(c: ThemeColors): ArtColors {
  const body = c.text3;
  return {
    body,
    equipment: c.text2,
    idle: over(c.text2, body, IDLE_STRENGTH),
    helper: over(c.accent, body, HELPER_STRENGTH),
    main: c.accent,
  };
}
