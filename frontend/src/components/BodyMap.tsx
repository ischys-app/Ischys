/**
 * The body diagram (#66).
 *
 * Tinted by how much each region has been worked, and deliberately NOT a heat
 * map: the purpose is spotting what's been neglected, and a red-hot chest tells
 * you nothing you didn't already know. Worked regions climb a neutral grey
 * ramp; the ones that stand out are the untouched ones, outlined in warning.
 */
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { BODY_ART, BODY_VIEWBOX, type BodyShape, type Figure } from '../data/bodyMap';
import { isNeglected, tintFor, type MuscleTint } from '../domain/muscleMap';
import { color, themed } from '../theme/tokens';
import { useThemed } from '../theme/ThemeProvider';

/** Neutral ramp — more work reads as brighter, never as hotter. */
const TINT: Record<MuscleTint, string> = themed(() => ({
  none: color.surface3,
  low: color.text3,
  medium: color.text2,
  high: color.text1,
}));

/** The art stores one half of the body; this draws the other. */
const MIRROR = `translate(${BODY_VIEWBOX.width},0) scale(-1,1)`;

type Props = {
  side: 'front' | 'back';
  /** Which body the muscles are drawn on. */
  figure: Figure;
  /** Region key -> weighted sets per week, from `aggregateMuscleWork`. */
  work: Map<string, number>;
  /** Days of training history, for the neglect rule. */
  historyDays: number;
  hidden?: Set<string>;
  /** A plain picture of the body with no data: drawn bolder so it reads on any card. */
  preview?: boolean;
  /** Region whose shapes get the accent outline, on both halves. */
  selected?: string | null;
  /** Tapping a region opens its breakdown. Omitted → the diagram is inert. */
  onPressRegion?: (region: string) => void;
  width?: number;
};

export const BodyMap = memo(function BodyMap({
  side,
  figure,
  work,
  historyDays,
  hidden,
  preview,
  selected,
  onPressRegion,
  width = 150,
}: Props) {
  useThemed();
  const art = BODY_ART[figure][side];
  const height = (width / BODY_VIEWBOX.width) * BODY_VIEWBOX.height;

  // `onPress` on an SVG path gives a tap target the exact shape of the muscle,
  // which a wrapping View could not.
  const half = (s: BodyShape, i: number) => {
    const isHidden = !!hidden?.has(s.m);
    const sets = work.get(s.m) ?? 0;
    const isSelected = selected === s.m;
    const neglected = !isSelected && isNeglected(sets, historyDays, isHidden);
    return (
      <Path
        // The outline kind is part of the key: react-native-svg keeps a path's old
        // dashes when the prop goes away, so a changed outline gets a fresh path.
        key={`${s.name}-${i}-${isSelected ? 'sel' : neglected ? 'gap' : 'plain'}`}
        d={s.d}
        fill={preview ? color.text2 : isHidden ? color.surface2 : TINT[tintFor(sets)]}
        stroke={isSelected ? color.accent : neglected ? color.warning : undefined}
        strokeWidth={isSelected ? 1.3 : neglected ? 0.8 : 0}
        strokeDasharray={neglected ? '2 1.6' : undefined}
        onPress={onPressRegion ? () => onPressRegion(s.m) : undefined}
      />
    );
  };

  return (
    <View style={styles.wrap}>
      <Svg width={width} height={height} viewBox={`0 0 ${BODY_VIEWBOX.width} ${BODY_VIEWBOX.height}`}>
        {/* The silhouette first, so muscles draw over it. */}
        <Path d={art.outline} fill={preview ? color.text3 : color.surface2} />
        <G>{art.shapes.map(half)}</G>
        <G transform={MIRROR}>{art.shapes.map(half)}</G>
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
});
