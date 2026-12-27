/**
 * "Copied" toast (design STX-02): the Settings toast pill with a leading
 * success check. Fades in when `visible` turns on, out when it turns off; the
 * owner runs the 1600 ms timer.
 */
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { t } from '../i18n';
import { color, font, themed } from '../theme/tokens';
import { useThemed } from '../theme/ThemeProvider';
import { CheckIcon } from './icons';

export function CopiedToast({ visible, bottom }: { visible: boolean; bottom: number }) {
  useThemed();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: 150, useNativeDriver: true }).start();
  }, [visible, opacity]);

  return (
    <Animated.View style={[styles.wrap, { bottom, opacity }]} pointerEvents="none" accessibilityLiveRegion="polite" accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}>
      <View style={styles.pill}>
        <CheckIcon size={13} strokeWidth={2.8} color={color.success} />
        <Text style={styles.text}>{t('shareText.copied')}</Text>
      </View>
    </Animated.View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: 24, right: 24, zIndex: 40, alignItems: 'center' },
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
    text: { fontFamily: font.monoMedium, fontSize: 12, color: color.text1 },
  }),
);
