/**
 * The Exercise Library's "Added to / Removed from favourites" toast (design
 * EEF-07): the Settings toast pill with a leading star. Fades in for each new
 * toggle (`toast.id`) and out when `toast` goes null, keeping its last text on
 * screen while it fades. The screen owns the 2000 ms timer.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { t } from '../i18n';
import { color, font, themed } from '../theme/tokens';
import { useThemed } from '../theme/ThemeProvider';
import { StarIcon } from './icons';

export type FavouriteToastState = { added: boolean; id: number } | null;

export function FavouriteToast({ toast, bottom }: { toast: FavouriteToastState; bottom: number }) {
  useThemed();
  const opacity = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState<{ added: boolean; id: number } | null>(toast);

  useEffect(() => {
    if (toast) {
      setShown(toast);
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    } else {
      Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setShown(null);
      });
    }
  }, [toast, opacity]);

  if (!shown) return null;
  const label = shown.added ? t('library.favAdded') : t('library.favRemoved');
  return (
    <Animated.View
      style={[styles.wrap, { bottom, opacity }]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.pill}>
        <StarIcon
          size={13}
          strokeWidth={2}
          filled={shown.added}
          color={shown.added ? color.accent : color.text2}
        />
        <Text style={styles.text}>{label}</Text>
      </View>
    </Animated.View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: 24,
      right: 24,
      zIndex: 40,
      alignItems: 'center',
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: color.surface2,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    text: {
      fontFamily: font.monoMedium,
      fontSize: 12,
      color: color.text1,
    },
  }),
);
