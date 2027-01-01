import { t } from '../../src/i18n';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as SecureStore from '../../src/lib/secureStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ProfileOut, RecordOut, WorkoutListItem } from '../../src/api/types';
import { getProfile, listRecentRecords, listWorkouts } from '../../src/api/workouts';
import { ChevronDownIcon, ChevronRightIcon, DeviceIcon, HeartFilledIcon, SettingsIcon, StarIcon } from '../../src/components/icons';
import { ProfileAvatar } from '../../src/components/ProfileAvatar';
import { firstName } from '../../src/domain/profiles';
import { PROFILES_ENABLED, useActiveProfile } from '../../src/lib/activeProfile';
import { openProfileSwitcher } from '../../src/lib/profileSwitcherStore';
import { fmtMonthYear, fmtVolumeLarge, metricLabel } from '../../src/lib/format';
import { buildWeeklyBars, WEEK_BARS, type WeeklyBars } from '../../src/lib/weeklyBars';
import { DEFAULT_NAME, setProfileName } from '../../src/lib/profileName';
import { BodyMap } from '../../src/components/BodyMap';
import { aggregateMuscleWork, isNeglected } from '../../src/domain/muscleMap';
import { loadBodyFigure, useBodyFigure } from '../../src/lib/bodyFigure';
import { muscleWorkEntries } from '../../src/data/muscleMapRepo';
import { getSettings } from '../../src/data/settingsRepo';
import { latestMeasurements, type MeasurementRow } from '../../src/data/measurementsRepo';
import { formatMeasurement, type MetricId } from '../../src/domain/measurements';
import { recordDisplay } from '../../src/domain/records';
import { healthCopy } from '../../src/lib/healthSyncPlatform';
import { useWeightUnit } from '../../src/lib/weightUnit';
import { color, font, themed, withAlpha } from '../../src/theme/tokens';
import { localizeNumber } from '../../src/domain/units';
import { getLang } from '../../src/i18n/current';
import { muscleNameLabel } from '../../src/i18n/catalogNames';
import { useThemed } from '../../src/theme/ThemeProvider';
import { profileNameLabel } from '../../src/i18n/defaultLabels';
import { upperDisplay } from '../../src/i18n/upper';

const BAR_MAX_HEIGHT = 56;
const BAR_MIN_HEIGHT = 3;

/** Profile tab — identity, aggregate stats, weekly bars, PRs, sync status. */
export default function Profile() {
  useThemed();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Header is an absolute overlay of variable height (safe-area inset + content).
  // Measure it so the scroll content clears it on every device, rather than
  // trusting a hardcoded padding that only happened to fit one inset.
  const [headerH, setHeaderH] = useState(0);
  const unit = useWeightUnit();
  // With 2+ profiles the header names whose profile this is and opens the
  // switcher (P3). With one, everything here is as it was.
  const { profile: active, count } = useActiveProfile();
  const multi = PROFILES_ENABLED && count > 1;

  const [profile, setProfile] = useState<ProfileOut | null>(null);
  const [records, setRecords] = useState<RecordOut[] | null>(null);
  const [workouts, setWorkouts] = useState<WorkoutListItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [healthConnected, setHealthConnected] = useState(false);
  const [muscle, setMuscle] = useState<{ work: Map<string, number>; historyDays: number } | null>(null);
  const figure = useBodyFigure();
  const [measurements, setMeasurements] = useState<Map<MetricId, MeasurementRow>>(new Map());

  useEffect(() => {
    let alive = true;
    void latestMeasurements()
      .then((m) => {
        if (alive) setMeasurements(m);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Inline name editing. `draft` is null when not editing.
  const [draft, setDraft] = useState<string | null>(null);
  const beginEditName = () => setDraft(profile && profile.name !== DEFAULT_NAME ? profile.name : '');
  const commitName = async () => {
    if (draft === null) return;
    const next = draft.trim() || DEFAULT_NAME;
    setDraft(null);
    setProfile((p) => (p ? { ...p, name: next } : p)); // optimistic
    await setProfileName(next);
  };

  // Refresh Health-connection flag whenever this tab regains focus (e.g. after
  // connecting in /health), so the pill appears/disappears without a full reload.
  //
  // Stats, records, the workout list and muscle work load here too, on focus
  // rather than once on mount: a workout finished, edited or deleted elsewhere
  // must show when we come back to this tab, as History and Home do.
  useFocusEffect(
    useCallback(() => {
      try {
        setHealthConnected(SecureStore.getItem('ischys.healthConnected') === '1');
      } catch {
        // web / unsupported platform — leave prior value
      }

      let cancelled = false;
      void loadBodyFigure(getSettings);
      void muscleWorkEntries(7)
        .then((r) => {
          if (cancelled) return;
          setMuscle({
            work: aggregateMuscleWork({ entries: r.entries, windowDays: 7, today: new Date() }),
            historyDays: r.historyDays,
          });
        })
        .catch(() => {});
      Promise.all([
        getProfile().catch(() => null),
        listRecentRecords(10).catch(() => [] as RecordOut[]),
        listWorkouts({ limit: 300, status: 'completed' }).catch(() => [] as WorkoutListItem[]),
      ])
        .then(([p, r, w]) => {
          if (cancelled) return;
          setProfile(p);
          setRecords(r);
          setWorkouts(w);
          setLoading(false);
        })
        .catch(() => {
          // Each call above already catches, so this cannot fire today — but a
          // rejection here would otherwise leave the spinner up forever.
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const bars = useMemo<WeeklyBars>(() => {
    if (!workouts) return { counts: Array(WEEK_BARS).fill(0), avg: 0, max: 0, ticks: [] };
    return buildWeeklyBars(workouts);
  }, [workouts]);

  const stats = profile?.stats;
  const vol = stats ? fmtVolumeLarge(stats.volume_lifted, unit) : { value: '—', unit: '' };
  const trainingSince = fmtMonthYear(profile?.training_since);
  const location = profile?.location ?? '';
  const subtitle = location && trainingSince
    ? t('profile.trainingSince', { place: location, date: trainingSince })
    : location
      ? location
      : trainingSince
        ? t('profile.trainingSinceOnly', { date: trainingSince })
        : '';
  const initial = upperDisplay(profile?.name ? (Array.from(profileNameLabel(profile.name.trim()))[0] ?? '—') : '—');
  const year = new Date().getFullYear();

  const displayStats: { label: string; value: string; unit: string }[] = [
    { label: t('profile.statWorkouts'), value: stats ? String(stats.workouts) : '—', unit: '' },
    { label: t('profile.statThisYear'), value: stats ? String(stats.this_year) : '—', unit: '' },
    { label: t('profile.statVolume'), value: vol.value, unit: vol.unit },
    { label: t('profile.statStreak'), value: stats ? String(stats.current_streak) : '—', unit: ` ${t('profile.weeksUnit')}` },
  ];

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, headerH ? { paddingTop: headerH } : null]}
      >
        {loading && <Text style={styles.loading}>{t('common.loading')}</Text>}

        {!loading && (
          <View>
            {/* Identity row */}
            <View style={styles.identity}>
              {multi ? (
                <ProfileAvatar profile={active} size={62} tint={color.accent} />
              ) : (
                // One profile: today's avatar, exactly (Dynamic Type and
                // VoiceOver included). The one-profile screen doesn't change.
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initial}</Text>
                </View>
              )}
              <View style={styles.identityText}>
                {draft !== null ? (
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    onSubmitEditing={commitName}
                    onBlur={commitName}
                    placeholder={profileNameLabel(DEFAULT_NAME)}
                    placeholderTextColor={color.text3}
                    autoFocus
                    autoCapitalize="words"
                    returnKeyType="done"
                    maxLength={40}
                    selectionColor={color.accent}
                    style={[styles.name, styles.nameInput]}
                    accessibilityLabel={t('profile.nameLabel')}
                  />
                ) : (
                  <Text
                    style={styles.name}
                    numberOfLines={1}
                    onPress={beginEditName}
                    accessibilityRole="button"
                    accessibilityLabel={t('profile.editName')}
                  >
                    {profile ? profileNameLabel(profile.name) : '—'}
                  </Text>
                )}
                {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
              </View>
            </View>

            {/* Stats grid */}
            <View style={styles.grid}>
              <View style={styles.gridRow}>
                {displayStats.slice(0, 2).map((s) => (
                  <StatCell key={s.label} label={s.label} value={s.value} unit={s.unit} />
                ))}
              </View>
              <View style={styles.gridRow}>
                {displayStats.slice(2, 4).map((s) => (
                  <StatCell key={s.label} label={s.label} value={s.value} unit={s.unit} />
                ))}
              </View>
            </View>

            {/* Weekly bars card */}
            <View style={styles.barsCard}>
              <View style={styles.barsHeader}>
                <Text style={styles.barsLabel}>{upperDisplay(t('profile.barsLabel', { year }))}</Text>
                <Text style={styles.barsAvg}>{t('profile.barsAvg', { value: localizeNumber(bars.avg.toFixed(1)) })}</Text>
              </View>
              <View style={styles.barsRow}>
                {bars.counts.map((count, i) => {
                  const height =
                    count === 0 || bars.max === 0
                      ? BAR_MIN_HEIGHT
                      : Math.max(BAR_MIN_HEIGHT, (count / bars.max) * BAR_MAX_HEIGHT);
                  return (
                    <View
                      key={i}
                      style={[
                        styles.bar,
                        {
                          height,
                          backgroundColor: count > 0 ? color.accent : color.surface3,
                        },
                      ]}
                    />
                  );
                })}
              </View>
              {/* Month axis — a label under the bar where each month begins, so
                  the 26 weeks read against the calendar rather than floating. */}
              <View style={styles.axisRow} pointerEvents="none">
                {bars.counts.map((_, i) => {
                  const tick = bars.ticks.find((tk) => tk.index === i);
                  return (
                    <View key={i} style={styles.axisCell}>
                      {tick && (
                        <Text style={styles.axisLabel} numberOfLines={1}>
                          {tick.label}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Measurements — the three most recent, as a way in. The full
                list lives on its own screen; this is a status line. */}
            <Text style={styles.recordsLabel}>{upperDisplay(t('profile.measurements'))}</Text>
            <Pressable style={styles.muscleCard} onPress={() => router.push('/measurements')}>
              <View style={styles.muscleText}>
                <Text style={styles.muscleTitle}>
                  {measurements.size === 0 ? t('profile.measurementsNone') : t('profile.measurementsLatest')}
                </Text>
                <Text style={styles.muscleSub}>
                  {measurements.size === 0
                    ? t('profile.measurementsHint')
                    : [...measurements.entries()]
                        .slice(0, 3)
                        .map(([m, r]) => formatMeasurement(r.value, m, { weightUnit: unit }))
                        .join('  ·  ')}
                </Text>
              </View>
              <ChevronRightIcon size={15} color={color.text3} strokeWidth={2.2} />
            </Pressable>

            {/* Muscle map — a shortcut into the full screen. Front only here:
                the card exists to show whether anything is being missed, and
                two figures at this size read as decoration. */}
            {muscle && (
              <>
                <Text style={styles.recordsLabel}>{upperDisplay(t('profile.muscleMap'))}</Text>
                <Pressable style={styles.muscleCard} onPress={() => router.push('/muscle-map')}>
                  <BodyMap side="front" figure={figure} work={muscle.work} historyDays={muscle.historyDays} width={92} />
                  <View style={styles.muscleText}>
                    <Text style={styles.muscleTitle}>{t('profile.last7')}</Text>
                    <Text style={styles.muscleSub}>
                      {(() => {
                        const missed = [...muscle.work.entries()].filter(([, n]) =>
                          isNeglected(n, muscle.historyDays, false),
                        );
                        if (missed.length === 0) return t('profile.allTrained');
                        return t('profile.notTrained', {
                          count: missed.length,
                          names: missed.slice(0, 3).map(([r]) => muscleNameLabel(r, getLang())).join(', '),
                        });
                      })()}
                    </Text>
                  </View>
                  <ChevronRightIcon size={15} color={color.text3} strokeWidth={2.2} />
                </Pressable>
              </>
            )}

            {/* Records */}
            <Text style={styles.recordsLabel}>{upperDisplay(t('profile.recentRecords'))}</Text>
            <View style={styles.recordsList}>
              {records && records.length === 0 && (
                <Text style={styles.emptyRecords}>{t('profile.noRecords')}</Text>
              )}
              {records?.map((r, i) => (
                // Name the lift when the local record carries it; fall back to
                // the metric label otherwise.
                <View key={`${r.metric}-${i}`} style={styles.recordRow}>
                  <StarIcon size={16} color={color.success} strokeWidth={2.2} />
                  <Text style={styles.recordName} numberOfLines={1}>
                    {r.exercise_name || metricLabel(r.metric)}
                  </Text>
                  <Text style={styles.recordValue}>
                    {recordDisplay(r.metric, r.value, r.display, unit)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Tools — calculators that don't belong to any one workout. */}
            <Text style={styles.recordsLabel}>{upperDisplay(t('profile.tools'))}</Text>
            <View style={styles.toolsList}>
              {[
                { label: t('profile.oneRmCalc'), sub: t('profile.oneRmSub'), to: '/one-rep-max' as const },
                { label: t('profile.plateCalc'), sub: t('profile.plateSub'), to: '/plates' as const },
                // VBT 1RM test.
                { label: 'VBT 1RM test', sub: 'Estimate your 1RM from bar speed in 3–5 sets', to: '/velocity/one-rm-test' as const },
              ].map((tool, i) => (
                <Pressable
                  key={tool.to}
                  onPress={() => router.push(tool.to)}
                  style={[styles.toolRow, i === 0 && styles.toolRowFirst]}
                  accessibilityRole="button"
                >
                  <View style={styles.toolText}>
                    <Text style={styles.toolLabel}>{tool.label}</Text>
                    <Text style={styles.toolSub}>{tool.sub}</Text>
                  </View>
                  <ChevronRightIcon size={15} color={color.text3} strokeWidth={2.2} />
                </Pressable>
              ))}
            </View>

            {/* On-device status — neutral. Green now lives only on receipts,
                where data is actually confirmed arriving; there is no synced
                state to imply here. */}
            <View style={styles.statusCard}>
              <View style={styles.statusTile}>
                <DeviceIcon size={19} color={color.text2} strokeWidth={2} />
              </View>
              <View style={styles.statusText}>
                <Text style={styles.statusTitle}>{t('profile.onDevice')}</Text>
                <Text style={styles.statusSub}>
                  {Platform.OS === 'ios' ? t('profile.backupIos') : t('profile.backupAndroid')}
                </Text>
              </View>
              <Text style={styles.statusBadge}>SQLite</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Fixed header overlay */}
      <View
        style={[styles.header, { paddingTop: insets.top + 12 }]}
        onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}
      >
        {multi ? (
          <Pressable
            onPress={openProfileSwitcher}
            style={({ pressed }) => [styles.whoButton, pressed && styles.whoButtonPressed]}
            accessibilityRole="button"
            accessibilityLabel={t('profile.switchCurrent', { name: profileNameLabel(active.name) })}
          >
            <Text style={[styles.title, styles.whoName]} numberOfLines={1}>
              {firstName(profileNameLabel(active.name)) || profileNameLabel(active.name)}
            </Text>
            <View style={styles.whoChevron}>
              <ChevronDownIcon size={16} color={color.text2} strokeWidth={2.6} />
            </View>
          </Pressable>
        ) : (
          <Text style={styles.title}>{t('tabs.profile')}</Text>
        )}
        <View style={styles.headerRight}>
          {multi && !active.isOwner && (
            // Health and the Watch are the owner's (#117): a neutral pill for
            // everyone else, to the screen that says so.
            <Pressable
              onPress={() => router.push('/health')}
              hitSlop={6}
              style={({ pressed }) => [styles.healthChip, styles.healthChipOff, pressed && styles.healthChipPressed]}
              accessibilityLabel={t('profile.healthOffLabel', { name: healthCopy(Platform.OS).name })}
              accessibilityRole="button"
            >
              <HeartFilledIcon size={12} color={color.text3} />
              <Text style={[styles.healthChipText, styles.healthChipTextOff]}>{t('profile.healthOffChip')}</Text>
            </Pressable>
          )}
          {healthConnected && !(multi && !active.isOwner) && (
            <Pressable
              onPress={() => router.push('/health')}
              hitSlop={6}
              style={({ pressed }) => [styles.healthChip, pressed && styles.healthChipPressed]}
              accessibilityLabel={t('profile.healthOnLabel', { name: healthCopy(Platform.OS).name })}
              accessibilityRole="button"
            >
              <HeartFilledIcon size={12} color={color.success} />
              <Text style={styles.healthChipText}>{t('profile.healthOnChip')}</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={6}
            style={({ pressed }) => [styles.settingsButton, pressed && styles.settingsButtonPressed]}
            accessibilityLabel={t('profile.settingsLabel')}
            accessibilityRole="button"
          >
            <SettingsIcon size={18} color={color.text2} strokeWidth={2} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function StatCell({ label, value, unit }: { label: string; value: string; unit: string }) {
  useThemed();
  return (
    <View style={styles.statCell}>
      <Text style={styles.statLabel}>{upperDisplay(label)}</Text>
      {/* Two Texts on a shared baseline, not one nested in the other: Android
          measures a nested span with its own size against the parent's
          metrics and draws the unit over the last digit. */}
      <View style={styles.statValueRow}>
        <Text style={styles.statValue}>{value}</Text>
        {!!unit && <Text style={styles.statUnit}>{unit}</Text>}
      </View>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: color.bg },
    content: { paddingTop: 108, paddingBottom: 108, paddingHorizontal: 16 },
    loading: {
      fontFamily: font.bodyRegular,
      fontSize: 14,
      color: color.text3,
      textAlign: 'center',
      marginTop: 24,
    },

    // Fixed header
    header: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingHorizontal: 20,
      paddingBottom: 12,
      backgroundColor: color.bg,
    },
    title: {
      fontFamily: font.displayBold,
      fontSize: 26,
      letterSpacing: -0.52,
      color: color.text1,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      gap: 10,
    },
    healthChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      height: 30,
      paddingHorizontal: 11,
      borderRadius: 999,
      backgroundColor: withAlpha(color.success, 0.10),
      borderWidth: 1,
      borderColor: withAlpha(color.success, 0.24),
    },
    healthChipPressed: { opacity: 0.75 },
    healthChipOff: { backgroundColor: color.surface2, borderColor: color.border },
    healthChipTextOff: { color: color.text2 },
    whoButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 44,
      minWidth: 0,
      flexShrink: 1,
      paddingRight: 6,
      borderRadius: 10,
    },
    whoButtonPressed: { opacity: 0.6 },
    whoName: { flexShrink: 1 },
    whoChevron: { flexShrink: 0, marginTop: 3 },
    healthChipText: {
      fontFamily: font.monoSemi,
      fontSize: 11,
      fontWeight: '600',
      color: color.success,
    },
    settingsButton: {
      width: 38,
      height: 38,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: color.border,
      backgroundColor: color.surface1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    settingsButtonPressed: { borderColor: color.text3 },

    // Identity row
    identity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 15,
      marginBottom: 22,
      paddingHorizontal: 2,
    },
    avatar: {
      width: 62,
      height: 62,
      borderRadius: 18,
      backgroundColor: color.surface3,
      borderWidth: 1,
      borderColor: color.border,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    avatarText: {
      fontFamily: font.monoBold,
      fontSize: 22,
      color: color.accent,
    },
    identityText: { flex: 1, minWidth: 0 },
    name: {
      fontFamily: font.displayBold,
      fontSize: 20,
      letterSpacing: -0.4,
      color: color.text1,
    },
    nameInput: {
      padding: 0,
      marginVertical: -2, // keep the row height stable when swapping Text -> TextInput
    },
    subtitle: {
      fontFamily: font.monoRegular,
      fontSize: 12,
      color: color.text3,
      marginTop: 3,
    },

    // Stats grid
    grid: { flexDirection: 'column', gap: 10, marginBottom: 12 },
    gridRow: { flexDirection: 'row', gap: 10 },
    statCell: {
      flex: 1,
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 15,
      padding: 15,
    },
    statLabel: {
      fontFamily: font.monoRegular,
      fontSize: 9.5,
      letterSpacing: 0.95,
      color: color.text3,
      marginBottom: 8,
    },
    statValueRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    statValue: {
      fontFamily: font.monoSemi,
      fontSize: 26,
      letterSpacing: -0.52,
      color: color.text1,
      fontVariant: ['tabular-nums'],
    },
    statUnit: {
      fontFamily: font.monoMedium,
      fontSize: 13,
      color: color.text3,
      letterSpacing: 0,
    },

    // Weekly bars card
    barsCard: {
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 16,
      padding: 16,
      marginBottom: 24,
    },
    barsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    barsLabel: {
      fontFamily: font.monoRegular,
      fontSize: 10,
      letterSpacing: 1.2,
      color: color.text3,
    },
    barsAvg: {
      fontFamily: font.monoRegular,
      fontSize: 12,
      color: color.success,
      fontVariant: ['tabular-nums'],
    },
    barsRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: 3,
      height: 60,
    },
    bar: {
      flex: 1,
      borderRadius: 2,
      minHeight: BAR_MIN_HEIGHT,
    },
    axisRow: {
      flexDirection: 'row',
      gap: 3,
      marginTop: 7,
    },
    axisCell: {
      flex: 1,
      alignItems: 'center',
      // Let a month label spill past its thin bar cell rather than clip.
      overflow: 'visible',
    },
    axisLabel: {
      fontFamily: font.monoRegular,
      fontSize: 9,
      color: color.text3,
      fontVariant: ['tabular-nums'],
      // Wider than the cell on purpose: without a width of its own Android
      // wraps the label to the bar's few pixels, one letter per line.
      width: 28,
      textAlign: 'center',
    },

    // Records
    recordsLabel: {
      fontFamily: font.monoRegular,
      fontSize: 11,
      letterSpacing: 1.54,
      color: color.text3,
      paddingHorizontal: 2,
      paddingBottom: 12,
    },
    recordsList: { flexDirection: 'column', gap: 8, marginBottom: 24 },
    recordRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 13,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    recordName: {
      flex: 1,
      fontFamily: font.bodyMedium,
      fontSize: 14,
      color: color.text1,
    },
    recordValue: {
      fontFamily: font.monoSemi,
      fontSize: 13.5,
      color: color.text1,
      fontVariant: ['tabular-nums'],
    },
    emptyRecords: {
      fontFamily: font.bodyRegular,
      fontSize: 13,
      color: color.text3,
      textAlign: 'center',
      paddingVertical: 12,
    },

    // On-device status (neutral)
    muscleCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 12,
      padding: 14,
      marginBottom: 16,
    },
    muscleText: { flex: 1, gap: 2 },
    muscleTitle: { fontFamily: font.titleSemi, fontSize: 15, color: color.text1 },
    muscleSub: { fontFamily: font.bodyRegular, fontSize: 12, lineHeight: 17, color: color.text3 },
    toolsList: {
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 12,
      overflow: 'hidden',
      marginBottom: 16,
    },
    toolRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      height: 56,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: color.hair,
    },
    toolRowFirst: { borderTopWidth: 0 },
    toolText: { gap: 1 },
    toolLabel: { fontFamily: font.bodyMedium, fontSize: 15, color: color.text1 },
    toolSub: { fontFamily: font.bodyRegular, fontSize: 12, color: color.text3 },
    statusCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 14,
      paddingVertical: 13,
      paddingHorizontal: 14,
    },
    statusTile: {
      width: 38,
      height: 38,
      borderRadius: 11,
      backgroundColor: color.surface3,
      borderWidth: 1,
      borderColor: color.border,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    statusText: { flex: 1, minWidth: 0 },
    statusTitle: {
      fontFamily: font.titleSemi,
      fontSize: 13.5,
      color: color.text1,
    },
    statusSub: {
      fontFamily: font.monoRegular,
      fontSize: 11.5,
      color: color.text3,
      marginTop: 2,
    },
    statusBadge: {
      fontFamily: font.monoRegular,
      fontSize: 11,
      color: color.text3,
      flexShrink: 0,
    },
  }),
);
