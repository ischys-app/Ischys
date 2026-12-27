/**
 * Share as text (#181): pick Today / This week / This month, preview the exact
 * text, then Copy or Share.
 *
 * Source of truth: Design project, design_handoff_share_as_text/STX-02,
 * STX-02L (light), STX-03 (empty range) and its README.
 */
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { listShareWorkoutsSince } from '../data/shareTextRepo';
import {
  defaultRange,
  earliestStart,
  inRange,
  rangeStart,
  rangeText,
  type ShareRange,
  type ShareWorkout,
} from '../domain/shareText';
import { t } from '../i18n';
import { getLang } from '../i18n/current';
import { upperDisplay } from '../i18n/upper';
import { haptics } from '../lib/haptics';
import { fmtShortDay } from '../lib/format';
import { useWeightUnit } from '../lib/weightUnit';
import { accentA, color, font, themed } from '../theme/tokens';
import { useThemed } from '../theme/ThemeProvider';
import { CopiedToast } from './CopiedToast';
import { DraggableSheet } from './DraggableSheet';
import { CloseIcon, CopyTextIcon, ShareIcon } from './icons';
import { PressableScale } from './PressableScale';

const RANGES: { key: ShareRange; label: string; empty: string }[] = [
  { key: 'today', label: 'shareText.today', empty: 'shareText.emptyToday' },
  { key: 'week', label: 'shareText.week', empty: 'shareText.emptyWeek' },
  { key: 'month', label: 'shareText.month', empty: 'shareText.emptyMonth' },
];

const TOAST_MS = 1600;

/** The span label above the preview: "MON 14 – WED 16 DEC" style, from the range start to today. */
function spanLabel(range: ShareRange, now: Date): string {
  const lang = getLang();
  const today = fmtShortDay(now, lang);
  return upperDisplay(range === 'today' ? today : `${fmtShortDay(rangeStart(range, now), lang)} – ${today}`);
}

export function ShareTextSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  useThemed();
  const insets = useSafeAreaInsets();
  const unit = useWeightUnit();
  const [now, setNow] = useState(() => new Date());
  const [workouts, setWorkouts] = useState<ShareWorkout[] | null>(null);
  const [range, setRange] = useState<ShareRange>('today');
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Read once per opening; `now` is fixed while the sheet is open.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const at = new Date();
    setNow(at);
    setWorkouts(null);
    setCopied(false);
    listShareWorkoutsSince(earliestStart(at).getTime())
      .then((ws) => {
        if (!alive) return;
        setWorkouts(ws);
        setRange(defaultRange(ws, at));
      })
      .catch(() => alive && setWorkouts([]));
    return () => {
      alive = false;
    };
  }, [visible]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const counts = useMemo(
    () => Object.fromEntries(RANGES.map((r) => [r.key, workouts ? inRange(workouts, r.key, now).length : 0])) as Record<ShareRange, number>,
    [workouts, now],
  );
  const hasWorkouts = counts[range] > 0;
  const text = useMemo(
    () => (workouts && hasWorkouts ? rangeText(workouts, range, now, unit, getLang()) : ''),
    [workouts, hasWorkouts, range, now, unit],
  );
  const loading = workouts === null;
  const actionsOff = loading || !hasWorkouts;

  const onCopy = async () => {
    if (actionsOff) return;
    await Clipboard.setStringAsync(text);
    haptics.light();
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), TOAST_MS);
  };

  const onShare = async () => {
    if (actionsOff) return;
    try {
      await Share.share({ message: text });
    } catch {
      // a dismissed share sheet is not an error worth showing
    }
  };

  const emptyKey = RANGES.find((r) => r.key === range)!.empty;
  const bottomPad = Math.max(insets.bottom, 16) + 18;

  return (
    <DraggableSheet visible={visible} onClose={onClose} sheetStyle={[styles.sheet, { paddingBottom: bottomPad }]} handleOnly>
      {/* The grab handle: the rest is left to the preview's own scrolling. */}
      <View>
        <View style={styles.grabberWrap}>
          <View style={styles.grabber} />
        </View>

        <View style={styles.header}>
          <Text style={styles.title}>{t('shareText.title')}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('share.closeLabel')} style={styles.closeBtn}>
            <CloseIcon size={15} color={color.text2} strokeWidth={2.4} />
          </Pressable>
        </View>
        <Text style={styles.sub}>{t('shareText.sub')}</Text>
      </View>

      <View style={styles.ranges} accessibilityRole="radiogroup">
        {RANGES.map((r) => {
          const on = r.key === range;
          return (
            <Pressable
              key={r.key}
              onPress={() => {
                if (r.key !== range) haptics.light();
                setRange(r.key);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.range, on && styles.rangeOn]}
            >
              <Text style={[styles.rangeLabel, on && styles.accentText]} numberOfLines={1}>{t(r.label)}</Text>
              <Text style={[styles.rangeCount, on && styles.accentText]} numberOfLines={1}>
                {loading ? ' ' : t('shareText.workouts', { count: counts[r.key] })}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.previewHead}>
        <Text style={styles.previewLabel}>{upperDisplay(t('shareText.preview'))}</Text>
        <Text style={styles.previewSpan}>{spanLabel(range, now)}</Text>
      </View>

      <View style={styles.previewWrap}>
        {loading ? (
          <View style={styles.previewBox} />
        ) : hasWorkouts ? (
          <ScrollView style={styles.previewBox} contentContainerStyle={styles.previewContent} accessibilityLabel={t('shareText.preview')}>
            <Text style={styles.previewText} selectable>{text}</Text>
          </ScrollView>
        ) : (
          <View style={[styles.previewBox, styles.emptyBox]}>
            <Text style={styles.emptyTitle}>{t(emptyKey)}</Text>
            <Text style={styles.emptySub}>{t('shareText.emptySub')}</Text>
          </View>
        )}
      </View>

      <View style={styles.actions}>
        <CopiedToast visible={copied} bottom={50 + 12} />
        <PressableScale
          onPress={onCopy}
          disabled={actionsOff}
          style={[styles.copyBtn, actionsOff && styles.off]}
          accessibilityRole="button"
          accessibilityState={{ disabled: actionsOff }}
        >
          <CopyTextIcon color={color.text1} />
          <Text style={styles.copyText}>{t('shareText.copy')}</Text>
        </PressableScale>
        <PressableScale
          onPress={onShare}
          disabled={actionsOff}
          style={[styles.shareBtn, actionsOff && styles.off]}
          accessibilityRole="button"
          accessibilityState={{ disabled: actionsOff }}
        >
          <ShareIcon size={16} color={color.accentFg} />
          <Text style={styles.shareText}>{t('summary.share')}</Text>
        </PressableScale>
      </View>
    </DraggableSheet>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    sheet: {
      backgroundColor: color.surface1,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderTopColor: color.border,
      maxHeight: '94%',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -24 },
      shadowOpacity: 0.55,
      shadowRadius: 60,
      elevation: 20,
    },
    grabberWrap: { alignItems: 'center', paddingTop: 12, paddingBottom: 2 },
    grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: color.surface3 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 8,
      paddingHorizontal: 18,
      paddingBottom: 4,
    },
    title: { fontFamily: font.titleSemi, fontSize: 17, letterSpacing: -0.17, color: color.text1 },
    closeBtn: {
      width: 30,
      height: 30,
      borderRadius: 8,
      backgroundColor: color.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sub: {
      fontFamily: font.bodyRegular,
      fontSize: 13.5,
      lineHeight: 19,
      color: color.text2,
      paddingHorizontal: 18,
      paddingBottom: 14,
    },
    ranges: { flexDirection: 'row', gap: 8, paddingHorizontal: 18 },
    range: {
      flex: 1,
      height: 56,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: color.border,
      backgroundColor: color.surface2,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingHorizontal: 6,
    },
    rangeOn: { borderColor: color.accent, backgroundColor: accentA(0.12) },
    rangeLabel: { fontFamily: font.titleSemi, fontSize: 13.5, color: color.text1 },
    rangeCount: { fontFamily: font.monoRegular, fontSize: 11, color: color.text3 },
    accentText: { color: color.accent },
    previewHead: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingTop: 18,
      paddingHorizontal: 20,
      paddingBottom: 8,
    },
    previewLabel: { fontFamily: font.monoRegular, fontSize: 10, letterSpacing: 1.2, color: color.text3 },
    previewSpan: { fontFamily: font.monoRegular, fontSize: 11, color: color.text3 },
    previewWrap: { paddingHorizontal: 18 },
    previewBox: {
      height: 330,
      borderRadius: 12,
      backgroundColor: color.surface2,
      borderWidth: 1,
      borderColor: color.border,
    },
    previewContent: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 28 },
    previewText: { fontFamily: font.monoRegular, fontSize: 11.5, lineHeight: 17, color: color.text1 },
    emptyBox: {
      borderStyle: 'dashed',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    emptyTitle: { fontFamily: font.titleSemi, fontSize: 15, color: color.text1, textAlign: 'center' },
    emptySub: {
      fontFamily: font.bodyRegular,
      fontSize: 13.5,
      lineHeight: 19,
      color: color.text2,
      marginTop: 6,
      maxWidth: 240,
      textAlign: 'center',
    },
    actions: { flexDirection: 'row', gap: 10, paddingTop: 16, paddingHorizontal: 18 },
    copyBtn: {
      flex: 1,
      height: 50,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: color.border,
      backgroundColor: color.surface2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    copyText: { fontFamily: font.titleSemi, fontSize: 14.5, color: color.text1 },
    shareBtn: {
      flex: 1,
      height: 50,
      borderRadius: 12,
      backgroundColor: color.accent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    shareText: { fontFamily: font.displayBold, fontSize: 14.5, color: color.accentFg },
    off: { opacity: 0.4 },
  }),
);
