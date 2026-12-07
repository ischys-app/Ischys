/** Fixed top header: back, discard, title/status, Finish, and the TIME/VOLUME/SETS/HR/CAL strip. */
import { t } from '../../i18n';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, TAP_TARGET, themed, withAlpha } from '../../theme/tokens';
import { textScale } from '../../theme/textScale';
import { DraggableSheet } from '../DraggableSheet';
import { PressableScale } from '../PressableScale';
import { BackChevronIcon, FlameIcon, HeartFilledIcon, TrashIcon } from '../icons';
import { calColumnFlex, formatKcal, showCalColumn } from '../../lib/calorieDisplay';
import { ProfileAvatar } from '../ProfileAvatar';
import { useThemed } from '../../theme/ThemeProvider';

type Props = {
  topInset: number;
  name: string;
  status: string;
  time: string;
  volume: string;
  unit: string;
  sets: string;
  onBack: () => void;
  onFinish: () => void;
  /** Abandon the session without recording it. Omitted → no discard control. */
  onDiscard?: () => void;
  /** Live heart-rate BPM from a Watch, AirPods or another sensor. Non-null → HR column. */
  heartRate?: number | null;
  /** Live active calories (Watch, phone session or bodyweight estimate).
   *  Non-null → CAL column, with or without HR. Never shown as 0 or "—". */
  activeCal?: number | null;
  /** The CAL value is the bodyweight estimate: " est." follows it. */
  calEstimated?: boolean;
  /**
   * With 2+ profiles, whose workout this is (#117, P5): the status line
   * becomes chip + first name + `· STARTED 18:02`, not pressable. Omitted
   * with one profile, and the line is as it was.
   */
  who?: { initials: string; firstName: string; started: string } | null;
};

/** Pulsing heart glyph. Scale 1 → 1.28 → 1 over a 1s loop. */
function PulsingHeart({ size = 9 }: { size?: number }) {
  useThemed();
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.28,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [scale]);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <HeartFilledIcon size={size} color={color.error} />
    </Animated.View>
  );
}

/**
 * Discard is irreversible, so it needs a confirmation. The design wires the button
 * to a trigger but leaves the sheet undrawn — this reuses the app's bottom-sheet
 * pattern (grabber, drag-to-dismiss, 0.55 backdrop) and keeps the copy specific
 * about exactly what is lost.
 */
function ConfirmDiscardSheet({
  visible,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useThemed();
  const insets = useSafeAreaInsets();
  return (
    <DraggableSheet
      visible={visible}
      onClose={onCancel}
      sheetStyle={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
    >
      <View style={styles.grabberWrap}>
        <View style={styles.grabber} />
      </View>
      <View style={styles.sheetBody}>
        <Text style={styles.sheetTitle}>{t('workoutHeader.discardTitle')}</Text>
        <Text style={styles.sheetText}>
          {t('workoutHeader.discardBody')}
        </Text>
        <Pressable
          onPress={onConfirm}
          style={({ pressed }) => [styles.sheetDiscard, pressed && styles.sheetDiscardPressed]}
          accessibilityRole="button"
          accessibilityLabel={t('workoutHeader.discard')}
        >
          <Text maxFontSizeMultiplier={textScale.control} style={styles.sheetDiscardText}>{t('workoutHeader.discard')}</Text>
        </Pressable>
        <Pressable
          onPress={onCancel}
          style={({ pressed }) => [styles.sheetCancel, pressed && styles.sheetCancelPressed]}
          accessibilityRole="button"
        >
          <Text maxFontSizeMultiplier={textScale.control} style={styles.sheetCancelText}>{t('workoutHeader.keepGoing')}</Text>
        </Pressable>
      </View>
    </DraggableSheet>
  );
}

export function WorkoutHeader({
  topInset,
  name,
  status,
  time,
  volume,
  unit,
  sets,
  onBack,
  onFinish,
  onDiscard,
  heartRate,
  activeCal,
  calEstimated,
  who,
}: Props) {
  useThemed();
  const [confirmOpen, setConfirmOpen] = useState(false);
  // HR and CAL are independent columns in the data strip (mono label +
  // tabular value): HR when a sensor streams it, CAL whenever there is a
  // value of at least 1 kcal, even without HR (the bodyweight estimate).
  // CAL is always last.
  const hrShown = heartRate != null;
  const kcal = showCalColumn(activeCal) ? formatKcal(activeCal as number) : null;

  return (
    <View style={[styles.header, { paddingTop: topInset }]}>
      <View style={styles.topRow}>
        <Pressable
          onPress={onBack}
          style={styles.back}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('workoutHeader.minimise')}
          accessibilityHint={t('workoutHeader.minimiseHint')}
        >
          <BackChevronIcon color={color.text2} strokeWidth={2.2} />
        </Pressable>
        {onDiscard && (
          <Pressable
            onPress={() => setConfirmOpen(true)}
            style={({ pressed }) => [styles.discard, pressed && styles.discardPressed]}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('workoutHeader.discard')}
          >
            {({ pressed }) => (
              <TrashIcon size={16} color={pressed ? color.error : color.text3} strokeWidth={2.2} />
            )}
          </Pressable>
        )}
        <View style={styles.titleWrap}>
          <Text maxFontSizeMultiplier={textScale.display} style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {who ? (
            <View style={styles.whoRow}>
              <ProfileAvatar profile={who} size={18} />
              <Text maxFontSizeMultiplier={textScale.fixed} style={styles.whoName} numberOfLines={1}>
                {who.firstName}
              </Text>
              <Text maxFontSizeMultiplier={textScale.fixed} style={styles.whoStarted} numberOfLines={1}>
                {t('workoutHeader.startedBy', { time: who.started })}
              </Text>
            </View>
          ) : (
            <Text maxFontSizeMultiplier={textScale.fixed} style={styles.status}>{status}</Text>
          )}
        </View>
        <PressableScale onPress={onFinish} style={styles.finish}>
          <Text maxFontSizeMultiplier={textScale.fixed} style={styles.finishText}>{t('workoutHeader.finish')}</Text>
        </PressableScale>
      </View>

      <View style={styles.strip}>
        <View style={styles.statTime}>
          <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statLabel}>{t('workoutHeader.time')}</Text>
          <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statValue}>{time}</Text>
        </View>
        <View style={styles.statVolume}>
          <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statLabel}>{t('workoutHeader.volume')}</Text>
          <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statValue}>
            {volume}
            <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statUnit}> {unit}</Text>
          </Text>
        </View>
        <View style={styles.statSets}>
          <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statLabel}>{t('workoutHeader.sets')}</Text>
          <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statValue}>{sets}</Text>
        </View>
        {hrShown && (
          <View
            style={styles.statHr}
            accessible
            accessibilityLabel={t('workoutHeader.hrA11y', { bpm: String(heartRate) })}
          >
            <View style={styles.hrLabelRow}>
              <PulsingHeart size={9} />
              <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statLabel}>{t('workoutHeader.hr')}</Text>
            </View>
            <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statValue}>{String(heartRate)}</Text>
          </View>
        )}
        {kcal != null && (
          <View
            style={[styles.statCal, { flex: calColumnFlex(hrShown, !!calEstimated) }]}
            accessible
            accessibilityLabel={t(calEstimated ? 'workoutHeader.calA11yEstimated' : 'workoutHeader.calA11y', { kcal })}
          >
            <View style={styles.hrLabelRow}>
              <FlameIcon size={9} color={color.accent} />
              <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statLabel}>{t('workoutHeader.cal')}</Text>
            </View>
            <Text
              maxFontSizeMultiplier={textScale.fixed}
              style={styles.statValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {kcal}
              {calEstimated && (
                <Text maxFontSizeMultiplier={textScale.fixed} style={styles.statEst}> {t('workoutHeader.est')}</Text>
              )}
            </Text>
          </View>
        )}
      </View>

      {onDiscard && (
        <ConfirmDiscardSheet
          visible={confirmOpen}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            onDiscard();
          }}
        />
      )}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    header: {
      zIndex: 20,
      backgroundColor: color.headerBg,
      borderBottomWidth: 1,
      borderBottomColor: color.hair,
      paddingHorizontal: 16,
      paddingBottom: 12,
    },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
    back: {
      width: 34,
      height: 34,
      borderRadius: 9,
      backgroundColor: color.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Far left, beside the collapse chevron — opposite end from the primary Finish.
    discard: {
      width: 34,
      height: 34,
      borderRadius: 9,
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    discardPressed: { borderColor: withAlpha(color.error, 0.4) },
    titleWrap: { flex: 1, minWidth: 0 },
    name: { fontFamily: font.titleSemi, fontSize: 17, letterSpacing: -0.17, color: color.text1 },
    status: { fontFamily: font.monoRegular, fontSize: 11.5, color: color.text3 },
    whoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    whoName: { flexShrink: 1, fontFamily: font.titleSemi, fontSize: 12.5, color: color.text2 },
    whoStarted: {
      flexShrink: 0,
      fontFamily: font.monoRegular,
      fontSize: 11.5,
      color: color.text3,
      fontVariant: ['tabular-nums'],
    },
    finish: {
      height: 34,
      paddingHorizontal: 18,
      borderRadius: 9,
      backgroundColor: color.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    finishText: { fontFamily: font.titleSemi, fontSize: 14, color: color.accentFg },

    strip: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
    statTime: { flex: 1, flexDirection: 'column', gap: 2 },
    statVolume: { flex: 1.3, flexDirection: 'column', gap: 2 },
    statSets: { flex: 0.8, flexDirection: 'column', gap: 2 },
    statHr: { flex: 0.85, flexDirection: 'column', gap: 2 },
    statCal: { flex: 0.85, flexDirection: 'column', gap: 2 },
    hrLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    statLabel: {
      fontFamily: font.monoMedium,
      fontSize: 9.5,
      letterSpacing: 1.14,
      color: color.text3,
    },
    statValue: {
      fontFamily: font.monoSemi,
      fontSize: 18,
      color: color.text1,
      fontVariant: ['tabular-nums'],
    },
    statUnit: {
      fontFamily: font.monoMedium,
      fontSize: 11,
      color: color.text3,
    },
    // " est." after an estimated CAL: statUnit's size in text2, since text3 is
    // too faint for the one word that says the number is a guess.
    statEst: { fontFamily: font.monoMedium, fontSize: 11, color: color.text2 },

    // Confirm-discard sheet
    sheet: {
      backgroundColor: color.surface1,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderTopWidth: 1,
      borderTopColor: color.border,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -20 },
      shadowOpacity: 0.8,
      shadowRadius: 50,
      elevation: 20,
    },
    grabberWrap: { alignItems: 'center', justifyContent: 'center', paddingTop: 12, paddingBottom: 4 },
    grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: color.surface3 },
    sheetBody: { paddingHorizontal: 20, paddingTop: 10 },
    sheetTitle: {
      fontFamily: font.titleSemi,
      fontSize: 19,
      letterSpacing: -0.19,
      color: color.text1,
    },
    sheetText: {
      fontFamily: font.bodyRegular,
      fontSize: 14,
      lineHeight: 21,
      color: color.text2,
      marginTop: 10,
      marginBottom: 20,
    },
    sheetDiscard: {
      height: 52,
      borderRadius: 14,
      backgroundColor: color.error,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: TAP_TARGET,
    },
    sheetDiscardPressed: { opacity: 0.9 },
    sheetDiscardText: {
      fontFamily: font.displayBold,
      fontSize: 15,
      letterSpacing: -0.15,
      color: '#FFFFFF',
    },
    sheetCancel: {
      height: 50,
      borderRadius: 14,
      backgroundColor: color.surface2,
      borderWidth: 1,
      borderColor: color.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 10,
      minHeight: TAP_TARGET,
    },
    sheetCancelPressed: { borderColor: color.text3 },
    sheetCancelText: {
      fontFamily: font.titleSemi,
      fontSize: 14.5,
      color: color.text1,
    },
  }),
);
