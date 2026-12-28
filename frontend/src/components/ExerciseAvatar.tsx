/**
 * Exercise avatar: the seeded catalog image when we have one, initials otherwise.
 *
 * A catalog image is optional — many exercises simply don't have one. A miss is
 * therefore ordinary, not exceptional: on error we fall back to initials rather
 * than a broken tile.
 */
import { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { litRegions } from '../domain/exerciseArtLit';
import { useBodyFigure } from '../lib/bodyFigure';
import { exerciseArt, exerciseArtMuscles } from '../lib/exerciseArt';
import { upperDisplay } from '../i18n/upper';
import { color, font, themed } from '../theme/tokens';
import { ExerciseArt } from './ExerciseArt';
import { useThemed } from '../theme/ThemeProvider';

type Props = {
  imageUrl?: string | null;
  initials: string;
  /** Catalog id: when there is a picture for it, it stands in for the initials. */
  exerciseId?: string | null;
  /**
   * The exercise's muscles as it stands now, when the caller holds them, so an
   * edited exercise lights what it says it works. Left out: the catalog's.
   */
  primaryMuscle?: string | null;
  secondaryMuscles?: readonly string[];
  /** Accent-coloured initials, as cards outside the library draw them. */
  accentInitials?: boolean;
  size?: number;
  radius?: number;
  style?: ViewStyle;
};

export function ExerciseAvatar({
  imageUrl,
  initials,
  exerciseId,
  primaryMuscle,
  secondaryMuscles,
  accentInitials,
  size = 44,
  radius = 11,
  style,
}: Props) {
  useThemed();
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(imageUrl) && !failed;
  const figure = useBodyFigure();
  // A still: these appear in scrolling lists, where a loop in every row would
  // be noise.
  const art = useMemo(
    () => (showImage ? null : exerciseArt(exerciseId, figure)),
    [showImage, exerciseId, figure],
  );
  const lit = useMemo(() => {
    if (primaryMuscle !== undefined || secondaryMuscles !== undefined) {
      return litRegions(primaryMuscle, secondaryMuscles);
    }
    const own = exerciseArtMuscles(exerciseId);
    return litRegions(own.primary, own.secondary);
  }, [exerciseId, primaryMuscle, secondaryMuscles]);

  if (art) {
    return (
      <View
        style={[
          styles.base,
          { width: size, height: size, borderRadius: radius },
          styles.initialsBg,
          style,
        ]}
      >
        <ExerciseArt art={art} size={Math.round(size * 0.94)} lit={lit} tight animate={false} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.base,
        { width: size, height: size, borderRadius: radius },
        !showImage && styles.initialsBg,
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: imageUrl as string }}
          style={{ width: size, height: size, borderRadius: radius }}
          resizeMode="cover"
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text maxFontSizeMultiplier={1} style={[styles.initials, accentInitials && styles.initialsAccent, { fontSize: Math.max(11, size * 0.3) }]}>{upperDisplay(initials)}</Text>
      )}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    base: {
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      backgroundColor: color.surface2,
    },
    initialsBg: { backgroundColor: color.surface3 },
    initials: {
      fontFamily: font.monoSemi,
      color: color.text2,
      letterSpacing: 0.5,
    },
    initialsAccent: { color: color.accent, letterSpacing: 0 },
  }),
);
