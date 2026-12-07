/**
 * New Exercise — form for creating a custom catalog exercise.
 * Pushed by the "New" button in the Exercise Library modal.
 * Source of truth: export/ischys-app/New Exercise.dc.html.
 *
 * With `?edit=<id>` the same form edits a custom exercise (Edit Exercise,
 * design EEF-04): prefilled, Save enabled only once something changed, and
 * the kind locked once the exercise has logged sets.
 *
 * On save, POSTs to /exercises then pops back to the library. The library
 * re-fetches its exercise list on focus via useFocusEffect, so the new item
 * appears without any explicit hand-off.
 */
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CategoryOut, ExerciseKind, MuscleOut } from '../../src/api/types';
import {
  createExercise,
  ExercisePatchError,
  getExercise,
  hasLoggedSets,
  listCategories,
  listMuscles,
  patchExercise,
  type ExerciseEquipment,
} from '../../src/api/workouts';
import { ChevronRightIcon, LockIcon } from '../../src/components/icons';
import {
  formFromExercise,
  isFormChanged,
  nameError,
  patchFromForm,
  stepsFromText,
  type ExerciseFormState,
} from '../../src/domain/exerciseForm';
import { MusclePickerSheet } from '../../src/components/MusclePickerSheet';
import { PressableScale } from '../../src/components/PressableScale';
import { accentA, color, font, themed } from '../../src/theme/tokens';
import { useThemed } from '../../src/theme/ThemeProvider';
import { t } from '../../src/i18n';
import { getLang } from '../../src/i18n/current';
import { equipmentLabel } from '../../src/i18n/catalogNames';
import { upperDisplay } from '../../src/i18n/upper';

const titleCase = (s: string): string => (s.length ? s[0].toUpperCase() + s.slice(1) : s);

/** Stored equipment values; the label is the display name of each. */
const EQUIPMENT_VALUES: ExerciseEquipment[] = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'kettlebell',
  'band',
  'other',
];
const equipmentOptions = (): { label: string; value: ExerciseEquipment }[] =>
  EQUIPMENT_VALUES.map((value) => ({ label: titleCase(equipmentLabel(value, getLang())), value }));

const kindOptions = (): { label: string; value: ExerciseKind }[] => [
  { label: t('newExercise.kindWeighted'), value: 'weighted' },
  { label: t('newExercise.kindBodyweight'), value: 'bodyweight' },
];

export default function NewExercise() {
  useThemed();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ edit?: string }>();
  const editId = (Array.isArray(params.edit) ? params.edit[0] : params.edit) || null;

  const [name, setName] = useState('');
  const [nameFocused, setNameFocused] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<ExerciseEquipment | null>(null);
  const [kind, setKind] = useState<ExerciseKind>('weighted');
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [secondaryIds, setSecondaryIds] = useState<string[]>([]);
  const [howto, setHowto] = useState('');
  const [howtoFocused, setHowtoFocused] = useState(false);

  const [sheet, setSheet] = useState<'primary' | 'secondary' | null>(null);

  const [categories, setCategories] = useState<CategoryOut[]>([]);
  const [muscles, setMuscles] = useState<MuscleOut[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit mode: the form as the exercise stood when opened, and whether its
  // kind can still change. Create mode never loads anything.
  const [initial, setInitial] = useState<ExerciseFormState | null>(null);
  const [kindLocked, setKindLocked] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loaded = !editId || initial !== null;
  // Name validation: "required" only after the field was emptied; "taken"
  // while the name is still the one a save refused.
  const [nameCleared, setNameCleared] = useState(false);
  const [rejectedName, setRejectedName] = useState<string | null>(null);

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    Promise.all([getExercise(editId), hasLoggedSets(editId)])
      .then(([ex, locked]) => {
        if (cancelled) return;
        const f = formFromExercise(ex, EQUIPMENT_VALUES);
        setName(f.name);
        setCategoryId(f.categoryId);
        setEquipment(f.equipment as ExerciseEquipment | null);
        setKind(f.kind);
        setPrimaryId(f.primaryId);
        setSecondaryIds(f.secondaryIds);
        setHowto(f.howto);
        setKindLocked(locked);
        setInitial(f);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : t('exerciseDetail.loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [editId]);

  // Fetch categories + muscles in parallel on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cats, ms] = await Promise.all([
          listCategories().catch(() => [] as CategoryOut[]),
          listMuscles().catch(() => [] as MuscleOut[]),
        ]);
        if (cancelled) return;
        setCategories(cats);
        setMuscles(ms);
      } catch {
        // Non-fatal — user can still type a name and save.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const primaryMuscle = useMemo(
    () => muscles.find((m) => m.id === primaryId) ?? null,
    [muscles, primaryId],
  );

  const current: ExerciseFormState = {
    name,
    categoryId,
    equipment,
    kind,
    primaryId,
    secondaryIds,
    howto,
  };
  const nameErr = nameError(name, { cleared: nameCleared, rejectedName });
  const canSave = editId
    ? loaded && initial !== null && name.trim().length > 0 && nameErr !== 'taken' && isFormChanged(initial, current) && !saving
    : name.trim().length > 0 && nameErr !== 'taken' && !saving;

  const onChangeName = (v: string) => {
    setName(v);
    if (v.trim().length === 0) setNameCleared(true);
  };

  const onToggleSecondary = (id: string) => {
    setSecondaryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const onSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      if (editId) {
        await patchExercise(editId, patchFromForm(current, { kindLocked }), { rejectDuplicateName: true });
      } else {
        await createExercise({
          name: name.trim(),
          kind,
          equipment: equipment ?? 'other',
          category_id: categoryId,
          primary_muscle_id: primaryId,
          secondary_muscle_ids: secondaryIds,
          how_to_steps: stepsFromText(howto),
        });
      }
      router.back();
    } catch (e) {
      if (e instanceof ExercisePatchError && e.reason === 'duplicate_name') {
        // Said under the name field, where the fix is; no alert.
        setRejectedName(name);
        setSaving(false);
        return;
      }
      const msg = e instanceof Error ? e.message : t('newExercise.failed');
      setError(msg);
      if (Platform.OS !== 'web') Alert.alert(t('newExercise.couldNotSave'), msg);
      setSaving(false);
    }
  };

  const secondaryText =
    secondaryIds.length === 0
      ? t('newExercise.none')
      : t('newExercise.selected', { n: secondaryIds.length });

  const headerBottom = 100; // reserved space for the absolute header

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />

      {/* Form body */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingTop: headerBottom + insets.top,
          paddingHorizontal: 16,
          paddingBottom: 40 + insets.bottom,
          gap: 26,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!loaded ? (
          <Text style={styles.hint}>{loadError ?? t('common.loading')}</Text>
        ) : (
          <>
            {/* NAME */}
            <View>
              <Text style={styles.label}>{upperDisplay(t('newExercise.name'))}</Text>
              <TextInput
                value={name}
                onChangeText={onChangeName}
                onFocus={() => setNameFocused(true)}
                onBlur={() => setNameFocused(false)}
                placeholder={t('newExercise.namePlaceholder')}
                placeholderTextColor={color.text3}
                autoCorrect={false}
                style={[
                  styles.nameInput,
                  nameFocused && { borderColor: color.accent },
                  nameErr && { borderColor: color.error },
                ]}
              />
              {nameErr ? (
                <Text style={styles.nameError} accessibilityRole="alert">
                  {nameErr === 'taken' ? t('editExercise.nameTaken') : t('editExercise.nameRequired')}
                </Text>
              ) : null}
            </View>

            {/* CATEGORY */}
            <View>
              <Text style={styles.label}>{upperDisplay(t('newExercise.category'))}</Text>
              {categories.length === 0 ? (
                <Text style={styles.hint}>{t('common.loading')}</Text>
              ) : (
                <View style={styles.chipsRow}>
                  {categories.map((c) => {
                    const active = categoryId === c.id;
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => setCategoryId(active ? null : c.id)}
                        style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active ? styles.chipTextActive : styles.chipTextInactive,
                          ]}
                        >
                          {c.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* MUSCLES (primary + secondary in one card) */}
            <View>
              <View style={styles.musclesCard}>
                <Pressable
                  style={styles.muscleRow}
                  onPress={() => setSheet('primary')}
                  accessibilityRole="button"
                >
                  <Text style={styles.linkLabel}>{t('newExercise.primary')}</Text>
                  <Text
                    style={styles.linkValue}
                    numberOfLines={1}
                  >
                    {primaryMuscle ? primaryMuscle.name : t('newExercise.none')}
                  </Text>
                  <ChevronRightIcon size={14} color={color.text3} strokeWidth={2.2} />
                </Pressable>
                <View style={styles.muscleDivider} />
                <Pressable
                  style={styles.muscleRow}
                  onPress={() => setSheet('secondary')}
                  accessibilityRole="button"
                >
                  <Text style={styles.linkLabel}>{t('newExercise.secondary')}</Text>
                  <Text
                    style={styles.linkValue}
                    numberOfLines={1}
                  >
                    {secondaryText}
                  </Text>
                  <ChevronRightIcon size={14} color={color.text3} strokeWidth={2.2} />
                </Pressable>
              </View>
            </View>

            {/* EQUIPMENT */}
            <View>
              <Text style={styles.label}>{upperDisplay(t('newExercise.equipment'))}</Text>
              <View style={styles.chipsRow}>
                {equipmentOptions().map((opt) => {
                  const active = equipment === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setEquipment(active ? null : opt.value)}
                      style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active ? styles.chipTextActive : styles.chipTextInactive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* KIND */}
            <View>
              <Text style={styles.label}>{upperDisplay(t('newExercise.kind'))}</Text>
              <View
                style={[styles.segment, kindLocked && styles.segmentLocked]}
                pointerEvents={kindLocked ? 'none' : 'auto'}
              >
                {kindOptions().map((opt) => {
                  const active = kind === opt.value;
                  const tone = active ? color.text1 : color.text3;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setKind(opt.value)}
                      disabled={kindLocked}
                      style={[
                        styles.segmentOption,
                        active && styles.segmentOptionActive,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active, disabled: kindLocked }}
                    >
                      {kindLocked && active && <LockIcon size={13} color={tone} strokeWidth={2.2} />}
                      <Text style={[styles.segmentText, { color: tone }]}>{opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {kindLocked && <Text style={styles.kindLockedNote}>{t('editExercise.kindLocked')}</Text>}
            </View>

            {/* HOW TO */}
            <View>
              <Text style={styles.label}>{upperDisplay(t('newExercise.howTo'))}</Text>
              <TextInput
                value={howto}
                onChangeText={setHowto}
                onFocus={() => setHowtoFocused(true)}
                onBlur={() => setHowtoFocused(false)}
                multiline
                textAlignVertical="top"
                placeholder={t('newExercise.howToPlaceholder')}
                placeholderTextColor={color.text3}
                style={[
                  styles.howto,
                  howtoFocused && { borderColor: color.accent },
                ]}
              />
            </View>

            {error ? <Text style={styles.errorLine}>{error}</Text> : null}
          </>
        )}
      </ScrollView>

      {/* HEADER (absolute) */}
      <View style={[styles.header, { paddingTop: 54 + insets.top }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Text style={styles.cancel}>{t('common.cancel')}</Text>
        </Pressable>
        <Text style={styles.title}>{editId ? t('editExercise.title') : t('newExercise.title')}</Text>
        <PressableScale
          onPress={onSave}
          disabled={!canSave}
          hitSlop={8}
          style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]}
        >
          {saving ? (
            <ActivityIndicator color={color.accentFg} size="small" />
          ) : (
            <Text style={styles.saveText}>{t('common.save')}</Text>
          )}
        </PressableScale>
      </View>

      {/* Muscle picker sheet */}
      <MusclePickerSheet
        visible={sheet !== null}
        mode={sheet === 'secondary' ? 'secondary' : 'primary'}
        selectedPrimaryId={primaryId}
        selectedSecondaryIds={secondaryIds}
        onSelectPrimary={(id) => setPrimaryId(id)}
        onToggleSecondary={onToggleSecondary}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: color.bg },
    scroll: { flex: 1 },

    // Header ------------------------------------------------------------
    header: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 20,
      backgroundColor: color.headerBg,
      borderBottomWidth: 1,
      borderBottomColor: color.hair,
      paddingHorizontal: 16,
      paddingBottom: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    cancel: {
      fontFamily: font.titleSemi,
      fontSize: 15,
      color: color.text2,
    },
    title: {
      fontFamily: font.titleSemi,
      fontSize: 16,
      letterSpacing: -0.16,
      color: color.text1,
    },
    saveBtn: {
      height: 32,
      paddingHorizontal: 16,
      borderRadius: 9,
      backgroundColor: color.accent,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 60,
    },
    saveBtnDisabled: { opacity: 0.4 },
    saveText: {
      fontFamily: font.titleSemi,
      fontSize: 14,
      color: color.accentFg,
    },

    // Form --------------------------------------------------------------
    label: {
      fontFamily: font.monoMedium,
      fontSize: 10,
      letterSpacing: 1.0,
      color: color.text3,
      marginBottom: 9,
    },
    hint: {
      fontFamily: font.bodyRegular,
      fontSize: 13,
      color: color.text3,
    },

    nameInput: {
      height: 54,
      paddingHorizontal: 14,
      backgroundColor: color.surface2,
      borderWidth: 1.5,
      borderColor: color.border,
      borderRadius: 12,
      color: color.text1,
      fontFamily: font.monoMedium,
      fontSize: 15,
      fontVariant: ['tabular-nums'],
    },

    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      height: 38,
      paddingHorizontal: 14,
      borderRadius: 10,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipActive: {
      backgroundColor: accentA(0.12),
      borderColor: color.accent,
    },
    chipInactive: {
      backgroundColor: color.surface1,
      borderColor: color.border,
    },
    chipText: {
      fontFamily: font.titleSemi,
      fontSize: 13.5,
      fontWeight: '600',
    },
    chipTextActive: { color: color.accent },
    chipTextInactive: { color: color.text2 },

    // Muscles card (single surface-1 card wrapping the two rows)
    musclesCard: {
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 12,
      overflow: 'hidden',
    },
    muscleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      height: 56,
      paddingHorizontal: 14,
    },
    muscleDivider: {
      height: 1,
      backgroundColor: color.hair,
    },
    linkLabel: {
      flex: 1,
      minWidth: 0,
      fontFamily: font.titleSemi,
      fontSize: 14,
      color: color.text1,
    },
    linkValue: {
      fontFamily: font.monoRegular,
      fontSize: 13,
      color: color.text3,
      maxWidth: 160,
      fontVariant: ['tabular-nums'],
    },

    segment: {
      flexDirection: 'row',
      backgroundColor: color.surface2,
      borderRadius: 11,
      padding: 4,
      gap: 4,
    },
    segmentOption: {
      flex: 1,
      height: 40,
      borderRadius: 8,
      paddingHorizontal: 12,
      flexDirection: 'row',
      gap: 7,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentLocked: { opacity: 0.55 },
    kindLockedNote: {
      fontFamily: font.bodyRegular,
      fontSize: 12.5,
      lineHeight: 18,
      color: color.text2,
      marginTop: 9,
    },
    segmentOptionActive: {
      backgroundColor: color.surface3,
    },
    segmentText: {
      fontFamily: font.titleSemi,
      fontSize: 14,
      fontWeight: '600',
    },

    howto: {
      minHeight: 120,
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 12,
      backgroundColor: color.surface2,
      borderWidth: 1.5,
      borderColor: color.border,
      borderRadius: 12,
      color: color.text1,
      fontFamily: font.bodyRegular,
      fontSize: 14,
      lineHeight: 22,
    },

    nameError: {
      fontFamily: font.monoRegular,
      fontSize: 12,
      color: color.error,
      marginTop: 8,
    },
    errorLine: {
      fontFamily: font.monoRegular,
      fontSize: 12,
      color: color.error,
    },
  }),
);
