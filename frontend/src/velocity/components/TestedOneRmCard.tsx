/**
 * Exercise → Charts: the lift's tested 1RM. Set it by hand with a date (a
 * meet, a max-out day); a workout set heavier than it, of one rep or more,
 * moves it up by itself. Every change stays in the history below.
 */
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { toDisplay, toKg } from '../../domain/units';
import { useWeightUnit } from '../../lib/weightUnit';
import { color, font, themed } from '../../theme/tokens';
import { useThemed } from '../../theme/ThemeProvider';
import { addTestedOneRm, deleteTestedOneRm, heaviestLifted, loadTestedOneRm } from '../data';
import { velocityStore } from '../state';
import {
  currentOneRm,
  formatDay,
  newOneRmId,
  parseDay,
  sortEntries,
  sourceLabel,
  type OneRmEntry,
} from '../testedOneRm';

const dateText = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function TestedOneRmCard({ exerciseId }: { exerciseId: string }) {
  useThemed();
  const unit = useWeightUnit();
  const version = velocityStore.use((s) => s.oneRmVersion);
  const [entries, setEntries] = useState<OneRmEntry[]>([]);
  const [heaviest, setHeaviest] = useState<ReturnType<typeof heaviestLifted>>(null);
  const [editing, setEditing] = useState(false);
  const [kgText, setKgText] = useState('');
  const [dayText, setDayText] = useState(formatDay(Date.now()));
  const [showAll, setShowAll] = useState(false);

  const dsp = (kg: number) => Math.round((toDisplay(kg, unit) ?? kg) * 100) / 100;
  const fmt = (kg: number) => `${dsp(kg)} ${unit}`;

  useEffect(() => {
    try {
      setEntries(sortEntries(loadTestedOneRm([exerciseId])));
      setHeaviest(heaviestLifted(exerciseId));
    } catch {
      setEntries([]);
    }
  }, [exerciseId, version]);

  const bump = () => velocityStore.set((s) => ({ oneRmVersion: s.oneRmVersion + 1 }));
  const current = currentOneRm(entries);

  const startEdit = () => {
    setKgText(current ? String(dsp(current.kg)) : '');
    setDayText(formatDay(Date.now()));
    setEditing(true);
  };

  const save = () => {
    const n = Number(kgText.replace(',', '.'));
    const at = parseDay(dayText);
    if (!(n > 0)) return Alert.alert('1RM', `Enter the weight in ${unit}.`);
    if (at == null) return Alert.alert('1RM', 'Enter the date as YYYY-MM-DD.');
    try {
      addTestedOneRm({
        id: newOneRmId(),
        exerciseId,
        at,
        kg: toKg(n, unit) ?? n,
        source: 'manual',
        setId: null,
        reps: null,
      });
      setEditing(false);
      bump();
    } catch {
      Alert.alert('1RM', 'Something went wrong saving it. Nothing changed.');
    }
  };

  const useHeaviest = () => {
    if (!heaviest) return;
    try {
      addTestedOneRm({
        id: newOneRmId(),
        exerciseId,
        at: heaviest.at,
        kg: heaviest.kg,
        source: 'lift',
        setId: heaviest.setId,
        reps: heaviest.reps,
      });
      bump();
    } catch {
      // nothing changed
    }
  };

  const remove = (e: OneRmEntry) =>
    Alert.alert('Remove this entry?', `${fmt(e.kg)} on ${dateText(e.at)}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          try {
            deleteTestedOneRm(e.id);
            bump();
          } catch {
            // nothing changed
          }
        },
      },
    ]);

  const shown = showAll ? entries : entries.slice(0, 5);

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.label}>TESTED 1RM</Text>
        {!editing ? (
          <Pressable onPress={startEdit} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{current ? 'Update' : 'Set 1RM'}</Text>
          </Pressable>
        ) : null}
      </View>

      {current ? (
        <>
          <Text style={styles.value}>{fmt(current.kg)}</Text>
          <Text style={styles.sub}>
            {dateText(current.at)} · {sourceLabel(current, fmt)}
          </Text>
        </>
      ) : (
        <Text style={styles.sub}>
          Not set. Enter your best single (a meet or a max-out day), or start from your heaviest logged set. Heavier sets in
          workouts update it by themselves.
        </Text>
      )}

      {!current && heaviest && !editing ? (
        <Pressable style={styles.secondary} onPress={useHeaviest}>
          <Text style={styles.secondaryText}>
            Use heaviest logged: {fmt(heaviest.kg)} × {heaviest.reps} ({dateText(heaviest.at)})
          </Text>
        </Pressable>
      ) : null}

      {editing ? (
        <View style={styles.form}>
          <View style={styles.formRow}>
            <TextInput
              value={kgText}
              onChangeText={setKgText}
              keyboardType="decimal-pad"
              placeholder="1RM"
              placeholderTextColor={color.text3}
              style={[styles.input, styles.kg]}
              accessibilityLabel={`1RM in ${unit}`}
            />
            <Text style={styles.unit}>{unit}</Text>
            <TextInput
              value={dayText}
              onChangeText={setDayText}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={color.text3}
              style={[styles.input, styles.day]}
              accessibilityLabel="Date lifted"
            />
          </View>
          <View style={styles.formRow}>
            <Pressable style={styles.primary} onPress={save}>
              <Text style={styles.primaryText}>Save</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => setEditing(false)}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {entries.length > 1 || (entries.length === 1 && editing) ? (
        <View style={styles.history}>
          <Text style={styles.label}>HISTORY</Text>
          {shown.map((e, i) => {
            const prev = entries[entries.indexOf(e) + 1];
            const diff = prev ? e.kg - prev.kg : null;
            return (
              <Pressable key={e.id} style={styles.histRow} onLongPress={() => remove(e)} accessibilityHint="Long-press to remove">
                <Text style={styles.histDate}>{dateText(e.at)}</Text>
                <Text style={[styles.histKg, i === 0 && styles.histCurrent]}>{fmt(e.kg)}</Text>
                <Text style={[styles.histDiff, diff != null && diff < 0 && { color: color.warning }]}>
                  {diff == null ? '' : `${diff > 0 ? '+' : ''}${dsp(diff)}`}
                </Text>
                <Text style={styles.histSrc} numberOfLines={1}>
                  {e.source === 'lift' ? `× ${e.reps ?? 1} lifted` : 'by hand'}
                </Text>
              </Pressable>
            );
          })}
          {entries.length > 5 ? (
            <Pressable onPress={() => setShowAll((v) => !v)} hitSlop={6}>
              <Text style={styles.link}>{showAll ? 'Show less' : `Show all ${entries.length}`}</Text>
            </Pressable>
          ) : null}
          <Text style={styles.hint}>Long-press an entry to remove it.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    card: {
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 14,
      padding: 14,
      gap: 6,
      marginBottom: 12,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    label: { fontFamily: font.monoMedium, fontSize: 10, letterSpacing: 0.8, color: color.text3 },
    link: { fontFamily: font.bodyMedium, fontSize: 13, color: color.accent },
    value: { fontFamily: font.monoSemi, fontSize: 24, color: color.text1 },
    sub: { fontFamily: font.bodyRegular, fontSize: 12, lineHeight: 17, color: color.text2 },
    form: { gap: 8, marginTop: 4 },
    formRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    input: {
      backgroundColor: color.surface2,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
      fontFamily: font.monoMedium,
      fontSize: 15,
      color: color.text1,
    },
    kg: { width: 90 },
    day: { flex: 1 },
    unit: { fontFamily: font.monoRegular, fontSize: 13, color: color.text2 },
    primary: { flex: 1, backgroundColor: color.accent, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
    primaryText: { fontFamily: font.bodyMedium, fontSize: 14, color: color.accentFg },
    secondaryBtn: { flex: 1, backgroundColor: color.surface3, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
    secondary: { backgroundColor: color.surface3, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 },
    secondaryText: { fontFamily: font.bodyMedium, fontSize: 13, color: color.text1, textAlign: 'center' },
    history: { marginTop: 8, gap: 2 },
    histRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
    histDate: { width: 96, fontFamily: font.monoRegular, fontSize: 12, color: color.text2 },
    histKg: { width: 80, fontFamily: font.monoMedium, fontSize: 13, color: color.text1 },
    histCurrent: { color: color.success },
    histDiff: { width: 48, fontFamily: font.monoRegular, fontSize: 12, color: color.success },
    histSrc: { flex: 1, fontFamily: font.bodyRegular, fontSize: 12, color: color.text3 },
    hint: { fontFamily: font.bodyRegular, fontSize: 11, color: color.text3, marginTop: 4 },
  }),
);
