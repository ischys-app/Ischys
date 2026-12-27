/**
 * Exercise picture: the figure in the pose, its equipment, and the muscles the
 * exercise works lit in the accent (design handoff "Exercise art").
 *
 * The frames are ordered positions (start, middle, end), cross-faded out and
 * back so the figure reads as one rep rather than a slideshow. Frames are
 * stacked and only their opacity animates, so there is no layout work per tick.
 *
 * Lists pass `animate={false}` to hold one frame: a loop in every row would
 * pull focus mid-workout. A still shows the middle frame, which reads as the
 * exercise better than the start position does.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { pathsByRole, type LitRegions } from '../domain/exerciseArtLit';
import type { ArtFrame, ExerciseArt as Art } from '../lib/exerciseArt';
import { color } from '../theme/tokens';
import { useThemed } from '../theme/ThemeProvider';
import { artColors, type ArtColors } from './exerciseArtColors';

/** How long each frame is held before cross-fading to the next. */
const HOLD_MS = 900;
/** Cross-fade duration. Long enough to read as motion, short enough to feel deliberate. */
const FADE_MS = 260;

const NOTHING_LIT: LitRegions = { main: new Set(), helper: new Set() };

type Props = {
  art: Art;
  size: number;
  /** Which regions the exercise works. Omitted: every region is idle. */
  lit?: LitRegions;
  /**
   * Small sizes: crop to the figure and leave the idle muscles out (they are
   * invisible at that size and cost drawing time in lists).
   */
  tight?: boolean;
  /** Set false to hold the middle frame (e.g. in a dense list). */
  animate?: boolean;
  style?: ViewStyle;
};

const ROLES = ['idle', 'helper', 'main'] as const;

function Frame({
  frame,
  viewBox,
  size,
  lit,
  tight,
  colors,
}: {
  frame: ArtFrame;
  viewBox: string;
  size: number;
  lit: LitRegions;
  tight: boolean;
  colors: ArtColors;
}) {
  const paths = useMemo(() => pathsByRole(frame.regions, lit), [frame, lit]);
  return (
    <Svg width={size} height={size} viewBox={viewBox}>
      <Path d={frame.body} fill={colors.body} fillRule="evenodd" />
      {frame.equipment ? <Path d={frame.equipment} fill={colors.equipment} fillRule="evenodd" /> : null}
      {frame.shade ? <Path d={frame.shade} fill={colors.equipmentShade} fillRule="evenodd" /> : null}
      {/* Idle under helper under main, so a lit muscle is never covered. One
          path per role, however many regions it holds: every first-drawn path
          costs a native event, and a list draws many pictures. The key carries
          the path: react-native-svg can keep a stale shape when only a prop
          changes, so a change of lit muscles remounts it. */}
      {ROLES.map((role) =>
        (tight && role === 'idle') || !paths[role] ? null : (
          <Path key={`${role}-${paths[role].length}`} d={paths[role]} fill={colors[role]} fillRule="evenodd" />
        ),
      )}
    </Svg>
  );
}

export function ExerciseArt({ art, size, lit = NOTHING_LIT, tight = false, animate = true, style }: Props) {
  useThemed();
  const { frames } = art;
  const viewBox = tight ? art.tightViewBox : art.viewBox;
  const colors = artColors(color);
  // Deliberately NOT gated on Reduce Motion. This is a cross-dissolve between
  // still drawings (nothing moves, scales, or parallaxes) and a cross-dissolve
  // is the substitution Apple recommends *for* Reduce Motion. Callers that want
  // a still pass `animate={false}`.
  const looping = animate && frames.length > 1;

  // One opacity per frame; frame 0 starts visible.
  const opacities = useRef<Animated.Value[]>([]);
  if (opacities.current.length !== frames.length) {
    opacities.current = frames.map((_, i) => new Animated.Value(i === 0 ? 1 : 0));
  }

  useEffect(() => {
    if (!looping) return;
    opacities.current.forEach((v, i) => v.setValue(i === 0 ? 1 : 0));
    // Play the frames out and back (0,1,2,1), not 0,1,2,0. The frames are
    // positions through a rep, so cycling straight from the end back to the
    // start snaps the figure through the movement backwards; reversing through
    // the middle reads as the rep returning.
    const forward = frames.map((_, i) => i);
    const order = frames.length > 2 ? [...forward, ...forward.slice(1, -1).reverse()] : forward;

    let step = 0;
    const timer = setInterval(() => {
      const active = order[step % order.length];
      const next = order[(step + 1) % order.length];
      step += 1;
      if (next === active) return;
      Animated.parallel([
        Animated.timing(opacities.current[next], { toValue: 1, duration: FADE_MS, useNativeDriver: true }),
        Animated.timing(opacities.current[active], { toValue: 0, duration: FADE_MS, useNativeDriver: true }),
      ]).start();
    }, HOLD_MS);
    return () => clearInterval(timer);
  }, [looping, frames]);

  // A still mounts only the frame it shows. The hidden frames would still be
  // drawn, and every path react-native-svg draws for the first time dispatches
  // an event, which on Android is when Reanimated flushes its pending updates
  // (#186). In a list of avatars that is three times the work for nothing on
  // screen.
  if (!looping) {
    const still = frames[Math.min(1, frames.length - 1)];
    return (
      <View style={[{ width: size, height: size }, style]} pointerEvents="none">
        <Frame frame={still} viewBox={viewBox} size={size} lit={lit} tight={tight} colors={colors} />
      </View>
    );
  }

  return (
    <View style={[{ width: size, height: size }, style]} pointerEvents="none">
      {frames.map((frame, i) => (
        <Animated.View key={i} style={[StyleSheet.absoluteFill, { opacity: opacities.current[i] }]}>
          <Frame frame={frame} viewBox={viewBox} size={size} lit={lit} tight={tight} colors={colors} />
        </Animated.View>
      ))}
    </View>
  );
}
