/**
 * Exercise Detail → Charts: the velocity (VBT) section.
 *
 * - Velocity-based 1RM from the load-velocity profile, over time, with the
 *   minimum velocity threshold picked per exercise.
 * - Same weight, session by session: pick a load (e.g. 200 kg) and see the
 *   fastest rep, average velocity and rep-based e1RM each time you lifted it,
 *   with the change from the time before. Rep counts may differ.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { toDisplay, type Unit } from '../../domain/units';
import { useWeightUnit } from '../../lib/weightUnit';
import { color, font, themed, withAlpha } from '../../theme/tokens';
import { useThemed } from '../../theme/ThemeProvider';
import { loadOneRmTests, loadVbtHistory, type OneRmTest } from '../data';
import {
  lvProfile,
  MVT_OPTIONS,
  sessionsAtWeight,
  velocityOneRmTrend,
  weightsTrained,
  type VbtSet,
  type WeightSessionRow,
} from '../history';
import { getMvt, setMvt } from '../state';
import { VbtChart } from './VbtChart';

const DAY = 86_400_000;
const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const w = (kg: number, unit: Unit) => {
  const v = toDisplay(kg, unit) ?? kg;
  return `${Math.round(v * 10) / 10} ${unit}`;
};
const ms = (v: number) => `${v.toFixed(2)}`;

export function VbtSection({ exerciseId }: { exerciseId: string }) {
  useThemed();
  const unit = useWeightUnit();
  const [sets, setSets] = useState<VbtSet[] | null>(null);
  const [mvt, setMvtState] = useState(() => getMvt(exerciseId));
  const [weight, setWeight] = useState<number | null>(null);
  const [test, setTest] = useState<OneRmTest | null>(null);

  useFocusEffect(
    useCallback(() => {
      try {
        setSets(loadVbtHistory([exerciseId]).get(exerciseId) ?? []);
        setTest(loadOneRmTests(exerciseId)[0] ?? null);
      } catch {
        setSets([]);
      }
    }, [exerciseId]),
  );

  const weights = useMemo(() => (sets ? weightsTrained(sets) : []), [sets]);
  const selected = weight ?? weights[0]?.weightKg ?? null;
  const rows = useMemo(() => (sets && selected != null ? sessionsAtWeight(sets, selected) : []), [sets, selected]);
  const trend = useMemo(() => (sets ? velocityOneRmTrend(sets, mvt) : []), [sets, mvt]);
  const profile = useMemo(() => {
    if (!sets?.length) return null;
    const last = Math.max(...sets.map((s) => s.at));
    return lvProfile(
      sets.filter((s) => s.at > last - 28 * DAY),
      mvt,
    );
  }, [sets, mvt]);

  if (!sets) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.section}>VELOCITY (REPONE)</Text>
      {sets.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.muted}>No sensor sets for this exercise yet. Connect the RepOne during a workout and its reps land here.</Text>
        </View>
      ) : (
        <>
          <View style={styles.tiles}>
            <Tile label="VELOCITY 1RM" value={profile ? w(profile.oneRm, unit) : '—'} hint={profile ? `${profile.loads} loads · r² ${profile.r2}` : 'Needs 2+ loads 10 kg apart'} />
            <Tile
              label={selected != null ? `LAST @ ${w(selected, unit)}` : 'LAST SESSION'}
              value={rows.length ? `${ms(rows[rows.length - 1].average)} m/s` : '—'}
              hint={rows.length ? `fastest ${ms(rows[rows.length - 1].fastest)} m/s` : ''}
            />
          </View>

          {test ? (
            <View style={styles.tiles}>
              <Tile
                label="VBT TEST 1RM"
                value={w(test.oneRm, unit)}
                hint={`${date(test.at)} · R² ${test.r2} · MVT ${test.mvt.toFixed(2)} · ${test.points.length} sets`}
              />
            </View>
          ) : null}

          <View style={styles.chartCard}>
            <View style={styles.rowHead}>
              <Text style={styles.cardTitle}>Velocity-based 1RM</Text>
            </View>
            {trend.length ? (
              <VbtChart
                labels={trend.map((p) => date(p.at))}
                series={[{ label: '1RM', color: color.accent, values: trend.map((p) => toDisplay(p.oneRm, unit)) }]}
                fmt={(v) => `${Math.round(v)} ${unit}`}
              />
            ) : (
              <Text style={styles.muted}>Lift at two or more loads (10 kg apart) within 4 weeks to estimate it.</Text>
            )}
            <Text style={styles.label}>Velocity at 1RM (MVT)</Text>
            <View style={styles.chips}>
              {MVT_OPTIONS.map((m) => (
                <Pressable
                  key={m}
                  style={[styles.chip, mvt === m && styles.chipOn]}
                  onPress={() => {
                    setMvt(exerciseId, m);
                    setMvtState(m);
                  }}
                >
                  <Text style={[styles.chipText, mvt === m && styles.chipTextOn]}>{m.toFixed(2)}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.hint}>Typical: squat 0.30, bench 0.17, deadlift 0.15–0.20 m/s.</Text>
          </View>

          <Text style={styles.section}>SAME WEIGHT, SESSION BY SESSION</Text>
          <View style={styles.chips}>
            {weights.map((x) => (
              <Pressable
                key={x.weightKg}
                style={[styles.chip, selected === x.weightKg && styles.chipOn]}
                onPress={() => setWeight(x.weightKg)}
              >
                <Text style={[styles.chipText, selected === x.weightKg && styles.chipTextOn]}>
                  {w(x.weightKg, unit)} · {x.sessions}×
                </Text>
              </Pressable>
            ))}
          </View>

          {rows.length ? (
            <View style={styles.chartCard}>
              <VbtChart
                labels={rows.map((r) => date(r.at))}
                series={[
                  { label: 'Fastest', color: color.success, values: rows.map((r) => r.fastest) },
                  { label: 'Average', color: color.accent, values: rows.map((r) => r.average) },
                ]}
                fmt={(v) => `${v.toFixed(2)} m/s`}
              />
              <View style={styles.tableHead}>
                <Text style={[styles.th, styles.cDate]}>Date</Text>
                <Text style={[styles.th, styles.cReps]}>Reps</Text>
                <Text style={[styles.th, styles.cNum]}>Fastest</Text>
                <Text style={[styles.th, styles.cNum]}>Avg</Text>
                <Text style={[styles.th, styles.cNum]}>e1RM</Text>
              </View>
              {[...rows].reverse().map((r) => (
                <SessionRow key={r.workoutId} r={r} unit={unit} />
              ))}
              <Text style={styles.hint}>
                Change is against the previous session at this weight. Faster at the same load means the weight is getting easier.
                W = warm-up sets only (counted for speed, not e1RM).
              </Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function Delta({ v, suffix }: { v: number | null | undefined; suffix: string }) {
  if (v == null) return null;
  const tint = v > 0 ? color.success : v < 0 ? color.error : color.text3;
  return (
    <Text style={[styles.delta, { color: tint }]}>
      {v > 0 ? '▲' : v < 0 ? '▼' : '='} {Math.abs(v)}
      {suffix}
    </Text>
  );
}

function SessionRow({ r, unit }: { r: WeightSessionRow; unit: Unit }) {
  const reps =
    (r.warmup ? 'W ' : '') +
    (r.repsPerSet.length > 3 ? `${r.sets}×${Math.max(...r.repsPerSet)}` : r.repsPerSet.join(', '));
  return (
    <View style={styles.tr}>
      <Text style={[styles.td, styles.cDate]}>{date(r.at)}</Text>
      <Text style={[styles.td, styles.cReps]}>{reps}</Text>
      <View style={styles.cNum}>
        <Text style={styles.td}>{ms(r.fastest)}</Text>
        <Delta v={r.delta?.fastestPct} suffix="%" />
      </View>
      <View style={styles.cNum}>
        <Text style={styles.td}>{ms(r.average)}</Text>
        <Delta v={r.delta?.averagePct} suffix="%" />
      </View>
      <View style={styles.cNum}>
        <Text style={styles.td}>{r.e1rm != null ? Math.round(toDisplay(r.e1rm, unit) ?? r.e1rm) : '—'}</Text>
        <Delta
          v={r.delta?.e1rmKg != null ? Math.round((toDisplay(r.delta.e1rmKg, unit) ?? 0) * 10) / 10 : null}
          suffix={` ${unit}`}
        />
      </View>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    wrap: { gap: 10, marginTop: 24 },
    section: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1, color: color.text3, marginTop: 8 },
    card: { backgroundColor: color.surface1, borderWidth: 1, borderColor: color.border, borderRadius: 14, padding: 14 },
    chartCard: { backgroundColor: color.surface1, borderWidth: 1, borderColor: color.border, borderRadius: 14, padding: 14, gap: 8 },
    rowHead: { flexDirection: 'row', alignItems: 'center' },
    cardTitle: { fontFamily: font.titleSemi, fontSize: 14, color: color.text1 },
    tiles: { flexDirection: 'row', gap: 10 },
    tile: { flex: 1, backgroundColor: color.surface1, borderWidth: 1, borderColor: color.border, borderRadius: 14, padding: 14, gap: 4 },
    tileLabel: { fontFamily: font.monoMedium, fontSize: 10, letterSpacing: 0.8, color: color.text3 },
    tileValue: { fontFamily: font.monoSemi, fontSize: 20, color: color.text1 },
    muted: { fontFamily: font.bodyRegular, fontSize: 13, lineHeight: 19, color: color.text2 },
    hint: { fontFamily: font.bodyRegular, fontSize: 11, lineHeight: 16, color: color.text3 },
    label: { fontFamily: font.bodyMedium, fontSize: 12, color: color.text2, marginTop: 6 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { backgroundColor: color.surface2, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
    chipOn: { backgroundColor: withAlpha(color.accent, 0.2) },
    chipText: { fontFamily: font.monoMedium, fontSize: 12, color: color.text2 },
    chipTextOn: { color: color.accent },
    tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: color.hair, paddingBottom: 6, marginTop: 6 },
    th: { fontFamily: font.monoMedium, fontSize: 10, color: color.text3 },
    tr: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: color.hair },
    td: { fontFamily: font.monoMedium, fontSize: 13, color: color.text1 },
    delta: { fontFamily: font.monoRegular, fontSize: 10, marginTop: 1 },
    cDate: { flex: 1.1 },
    cReps: { flex: 1 },
    cNum: { flex: 1, alignItems: 'flex-end' },
  }),
);
