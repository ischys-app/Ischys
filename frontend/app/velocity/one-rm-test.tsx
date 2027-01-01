/**
 * Profile → Tools → VBT 1RM test.
 *
 * 1. Pick the exercise and confirm your current 1RM (prefilled from your last
 *    test, your velocity profile or your best rep-based e1RM) and the lift's
 *    minimum velocity threshold.
 * 2. Work up the suggested ladder (~45% → 85–90%) with maximum intent. Sensor
 *    reps land on the active set; tap a rep to throw it out (bounce, hitch).
 * 3. The load-velocity line and its 1RM update after every set. Save it.
 */
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';

import { toDisplay, toKg } from '../../src/domain/units';
import { useWeightUnit } from '../../src/lib/weightUnit';
import { color, font, themed, withAlpha } from '../../src/theme/tokens';
import { useThemed } from '../../src/theme/ThemeProvider';
import { ScreenHeader } from '../../src/velocity/components/ScreenHeader';
import { SensorStrip } from '../../src/velocity/components/SensorStrip';
import {
  loadOneRmTests,
  loadTestedOneRm,
  loadTrainedExercises,
  loadVbtHistory,
  saveOneRmTest,
  type TrainedExercise,
} from '../../src/velocity/data';
import { currentOneRm } from '../../src/velocity/testedOneRm';
import { lvProfile, MVT_OPTIONS } from '../../src/velocity/history';
import {
  equipmentCaveat,
  fastestClean,
  fitAdvice,
  suggestLadder,
  testResult,
  type LadderStep,
  type TestPoint,
} from '../../src/velocity/oneRmTest';
import { sensor } from '../../src/velocity/sensor';
import { getMvt, sensorStore, setMvt } from '../../src/velocity/state';

const DAY = 86_400_000;
const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export default function OneRmTestScreen() {
  useThemed();
  const router = useRouter();
  const unit = useWeightUnit();
  const demo = sensorStore.use((s) => s.demo);
  const dsp = (kg: number) => Math.round((toDisplay(kg, unit) ?? kg) * 10) / 10;
  const fromDsp = (v: number) => toKg(v, unit) ?? v;
  const step = unit === 'lb' ? 5 : 2.5;

  const [exercises, setExercises] = useState<TrainedExercise[]>([]);
  const [q, setQ] = useState('');
  const [exId, setExId] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [mvt, setMvtState] = useState(0.3);
  const [stage, setStage] = useState<'setup' | 'test'>('setup');
  const [ladder, setLadder] = useState<LadderStep[]>([]);
  const [points, setPoints] = useState<TestPoint[]>([]);
  const [active, setActive] = useState(0);
  const [manual, setManual] = useState('');

  useEffect(() => {
    try {
      setExercises(loadTrainedExercises());
    } catch {
      setExercises([]);
    }
  }, []);

  const exercise = exercises.find((e) => e.id === exId) ?? null;

  /** Prefill: tested 1RM, else last VBT test, else velocity profile (28 days), else best rep e1RM. */
  const pick = (e: TrainedExercise) => {
    setExId(e.id);
    setMvtState(getMvt(e.id));
    let kg: number | null = null;
    try {
      kg = currentOneRm(loadTestedOneRm([e.id]))?.kg ?? loadOneRmTests(e.id)[0]?.oneRm ?? null;
      if (kg == null) {
        const sets = loadVbtHistory([e.id]).get(e.id) ?? [];
        const last = sets.length ? Math.max(...sets.map((s) => s.at)) : 0;
        kg = lvProfile(sets.filter((s) => s.at > last - 28 * DAY), getMvt(e.id))?.oneRm ?? null;
      }
    } catch {
      // fall through
    }
    kg = kg ?? e.bestE1rm ?? null;
    setConfirmText(kg ? String(Math.round(dsp(kg) / step) * step) : '');
  };

  const confirmedKg = (() => {
    const n = Number(confirmText.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? fromDsp(n) : null;
  })();

  const start = () => {
    if (!exId || !confirmedKg) return;
    setMvt(exId, mvt);
    const l = suggestLadder(dsp(confirmedKg), step).map((s) => ({ ...s, loadKg: fromDsp(s.loadKg) }));
    setLadder(l);
    setPoints(l.map((s) => ({ loadKg: s.loadKg, reps: [], excluded: [] })));
    setActive(0);
    setStage('test');
  };

  // Sensor reps land on the active set while the test is open.
  const activeRef = useRef(active);
  activeRef.current = active;
  const confirmedRef = useRef(confirmedKg);
  confirmedRef.current = confirmedKg;
  useEffect(() => {
    if (stage !== 'test') return;
    return sensor.onRep((rep) => {
      setPoints((ps) =>
        ps.map((p, i) => {
          if (i !== activeRef.current) return p;
          let v = rep.meanVelocity;
          // Demo sensor: make speed follow the load so the test is believable.
          if (sensorStore.get().demo && confirmedRef.current) {
            const pct = p.loadKg / confirmedRef.current;
            v = Math.max(0.12, 1.45 - 1.2 * pct - 0.03 * p.reps.length + (Math.random() - 0.5) * 0.04);
            v = Math.round(v * 100) / 100;
          }
          return { ...p, reps: [...p.reps, v] };
        }),
      );
    });
  }, [stage]);

  const result = useMemo(() => testResult(points, mvt), [points, mvt]);

  const fmtKg = (kg: number) => `${dsp(kg)} ${unit}`;

  /** One more set past the plan, ~10% of the confirmed 1RM heavier than the last. */
  const addHeavierSet = () => {
    const last = points[points.length - 1]?.loadKg ?? 0;
    const jump = Math.max(step, Math.round((dsp(confirmedKg ?? last) * 0.1) / step) * step);
    const loadKg = fromDsp(Math.round((dsp(last) + jump) / step) * step);
    const pct = confirmedKg ? Math.round((100 * loadKg) / confirmedKg) : 0;
    setLadder((l) => [...l, { pct, loadKg, reps: '1–2', optional: true, note: 'Extra heavy set: crisp reps, full rest.' }]);
    setPoints((ps) => [...ps, { loadKg, reps: [], excluded: [] }]);
    setActive(points.length);
  };

  const confirmSave = () => {
    if (!result) return;
    if (!result.rough) return save();
    Alert.alert(
      'Rough estimate',
      `${fmtKg(result.oneRm)} leans on a long extrapolation from light sets. Save it anyway, or add heavier sets first?`,
      [
        { text: 'Add a heavier set', onPress: addHeavierSet },
        { text: 'Save anyway', style: 'destructive', onPress: save },
      ],
    );
  };

  const save = () => {
    if (!exId || !result) return;
    try {
      saveOneRmTest({
        id: newId(),
        exerciseId: exId,
        at: Date.now(),
        mvt,
        points: points.filter((p) => p.reps.length),
        oneRm: result.oneRm,
        r2: result.r2,
        confirmedKg,
      });
      setMvt(exId, mvt);
      Alert.alert('Saved', `${exercise?.name}: ${dsp(result.oneRm)} ${unit} (R² ${result.r2}). It shows on the exercise's Charts tab.`);
      router.back();
    } catch {
      Alert.alert('Not saved', 'Something went wrong storing the test. Nothing changed.');
    }
  };

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? exercises.filter((e) => e.name.toLowerCase().includes(n)) : exercises.slice(0, 12);
  }, [exercises, q]);

  return (
    <View style={styles.root}>
      <ScreenHeader title="VBT 1RM test" />
      <SensorStrip liveSetId={null} secondsLeft={null} onCloseNow={() => {}} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {stage === 'setup' ? (
          <>
            <Text style={styles.section}>1 · EXERCISE</Text>
            {exercise ? (
              <Pressable style={styles.card} onPress={() => setExId(null)}>
                <Text style={styles.cardTitle}>{exercise.name}</Text>
                <Text style={styles.hint}>Tap to change</Text>
              </Pressable>
            ) : (
              <View style={styles.card}>
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder="Search your lifts"
                  placeholderTextColor={color.text3}
                  style={styles.input}
                />
                {shown.map((e) => (
                  <Pressable key={e.id} style={styles.pickRow} onPress={() => pick(e)}>
                    <Text style={styles.pickName}>{e.name}</Text>
                    <Text style={styles.hint}>{e.bestE1rm ? `e1RM ${dsp(e.bestE1rm)} ${unit}` : ''}</Text>
                  </Pressable>
                ))}
                {!shown.length ? <Text style={styles.hint}>Log the lift once first, then test it here.</Text> : null}
              </View>
            )}

            {exercise ? (
              <>
                <Text style={styles.section}>2 · CONFIRM YOUR 1RM</Text>
                <View style={styles.card}>
                  <Text style={styles.hint}>Sets the load ladder. Prefilled from your last test, velocity profile or best set; adjust if it's off.</Text>
                  <View style={styles.row}>
                    <TextInput
                      value={confirmText}
                      onChangeText={setConfirmText}
                      keyboardType="decimal-pad"
                      placeholder="1RM"
                      placeholderTextColor={color.text3}
                      style={[styles.input, styles.big]}
                    />
                    <Text style={styles.unit}>{unit}</Text>
                  </View>
                  <Text style={styles.label}>Velocity at 1RM (MVT), m/s</Text>
                  <View style={styles.chips}>
                    {MVT_OPTIONS.map((m) => (
                      <Pressable key={m} style={[styles.chip, mvt === m && styles.chipOn]} onPress={() => setMvtState(m)}>
                        <Text style={[styles.chipText, mvt === m && styles.chipTextOn]}>{m.toFixed(2)}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.hint}>Squat ~0.25–0.35 · bench ~0.12–0.20 · deadlift ~0.15–0.20. Individuals vary.</Text>
                </View>
                {equipmentCaveat(exercise.equipment) ? (
                  <View style={[styles.card, styles.cardWarn]}>
                    <Text style={styles.body}>{equipmentCaveat(exercise.equipment)}</Text>
                  </View>
                ) : null}
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Before you start</Text>
                  <Text style={styles.body}>
                    Warm up first. Every rep with maximum intent. Keep reps low so fatigue doesn't blur the speed; rest 2–5 min once
                    past ~70%. Throw out any rep with a bounce, hitch or bar-path cheat.
                  </Text>
                </View>
                <Pressable style={[styles.cta, !confirmedKg && styles.ctaOff]} onPress={start} disabled={!confirmedKg}>
                  <Text style={styles.ctaText}>Start test</Text>
                </Pressable>
              </>
            ) : null}
          </>
        ) : (
          <>
            <Text style={styles.section}>
              {exercise?.name} · 1RM {confirmedKg ? dsp(confirmedKg) : '—'} {unit} · MVT {mvt.toFixed(2)}
            </Text>
            {demo ? <Text style={styles.hint}>Demo sensor: rep speeds are simulated from the load.</Text> : null}
            {ladder.map((s, i) => {
              const p = points[i];
              const on = i === active;
              const best = p ? fastestClean(p) : null;
              return (
                <Pressable key={i} style={[styles.card, on && styles.cardOn]} onPress={() => setActive(i)}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      Set {i + 1} · {s.pct}%{s.optional ? ' (optional)' : ''}
                    </Text>
                    <View style={styles.row}>
                      <TextInput
                        value={String(dsp(p.loadKg))}
                        onChangeText={(t) => {
                          const n = Number(t.replace(',', '.'));
                          if (Number.isFinite(n) && n > 0)
                            setPoints((ps) => ps.map((x, j) => (j === i ? { ...x, loadKg: fromDsp(n) } : x)));
                        }}
                        keyboardType="decimal-pad"
                        style={styles.loadInput}
                      />
                      <Text style={styles.unit}>{unit}</Text>
                    </View>
                  </View>
                  <Text style={styles.hint}>
                    {s.reps} reps · {s.note}
                  </Text>
                  {p.reps.length ? (
                    <View style={styles.chips}>
                      {p.reps.map((v, r) => {
                        const out = p.excluded.includes(r);
                        return (
                          <Pressable
                            key={r}
                            onPress={() =>
                              setPoints((ps) =>
                                ps.map((x, j) =>
                                  j === i
                                    ? { ...x, excluded: out ? x.excluded.filter((k) => k !== r) : [...x.excluded, r] }
                                    : x,
                                ),
                              )
                            }
                            style={[styles.rep, v === best && !out && styles.repBest, out && styles.repOut]}
                          >
                            <Text style={[styles.repText, out && styles.repTextOut]}>{v.toFixed(2)}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : on ? (
                    <Text style={styles.waiting}>Waiting for reps… lift when ready.</Text>
                  ) : null}
                  {on ? (
                    <View style={styles.row}>
                      <TextInput
                        value={manual}
                        onChangeText={setManual}
                        keyboardType="decimal-pad"
                        placeholder="m/s (no sensor)"
                        placeholderTextColor={color.text3}
                        style={[styles.input, { flex: 1 }]}
                      />
                      <Pressable
                        style={styles.smallBtn}
                        onPress={() => {
                          const v = Number(manual.replace(',', '.'));
                          if (!(v > 0 && v < 3)) return;
                          setPoints((ps) => ps.map((x, j) => (j === i ? { ...x, reps: [...x.reps, v] } : x)));
                          setManual('');
                        }}
                      >
                        <Text style={styles.smallBtnText}>Add rep</Text>
                      </Pressable>
                      {i < ladder.length - 1 ? (
                        <Pressable style={styles.smallBtn} onPress={() => setActive(i + 1)}>
                          <Text style={styles.smallBtnText}>Next set</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                  {p.reps.length ? <Text style={styles.hint}>Tap a rep to throw it out. Fastest clean rep counts.</Text> : null}
                </Pressable>
              );
            })}

            <Pressable style={styles.secondary} onPress={addHeavierSet}>
              <Text style={styles.secondaryText}>+ Add a heavier set</Text>
            </Pressable>

            <Text style={styles.section}>RESULT</Text>
            <View style={styles.card}>
              {result ? (
                <>
                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={styles.label}>{result.rough ? 'Rough guess' : 'Estimated 1RM'}</Text>
                      <Text style={[styles.result, result.rough && styles.resultRough]}>
                        {result.rough ? '~' : ''}
                        {dsp(result.oneRm)} {unit}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.quality, { color: QUALITY[result.quality]() }]}>
                        R² {result.r2} · {result.quality}
                      </Text>
                      <Text style={[styles.hint, result.rough && { color: color.warning }]}>
                        heaviest set {result.reachPct}% of it
                      </Text>
                      {confirmedKg ? (
                        <Text style={styles.hint}>
                          {result.oneRm >= confirmedKg ? '+' : ''}
                          {Math.round(((result.oneRm - confirmedKg) / confirmedKg) * 1000) / 10}% vs confirmed
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <LvChart points={result.points} intercept={result.intercept} slope={result.slope} mvt={mvt} oneRm={result.oneRm} />
                  {fitAdvice(result, confirmedKg, fmtKg).map((t) => (
                    <Text key={t} style={styles.hint}>
                      • {t}
                    </Text>
                  ))}
                  <Text style={styles.hint}>This is today's e1RM: readiness moves it day to day.</Text>
                </>
              ) : (
                <Text style={styles.hint}>Needs at least two sets, 10 kg apart, with a clean rep each.</Text>
              )}
            </View>
            <Pressable style={[styles.cta, !result && styles.ctaOff]} onPress={confirmSave} disabled={!result}>
              <Text style={styles.ctaText}>{result?.rough ? 'Save test (rough)' : 'Save test'}</Text>
            </Pressable>
            <Pressable style={styles.secondary} onPress={() => setStage('setup')}>
              <Text style={styles.secondaryText}>Back to setup</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const QUALITY = { good: () => color.success, fair: () => color.warning, poor: () => color.error } as const;

/** Load (x) vs velocity (y), the fitted line, and the MVT line. */
function LvChart({
  points,
  intercept,
  slope,
  mvt,
  oneRm,
}: {
  points: { loadKg: number; velocity: number }[];
  intercept: number;
  slope: number;
  mvt: number;
  oneRm: number;
}) {
  const [w, setW] = useState(0);
  const h = 170;
  const pad = 12;
  const xMax = oneRm * 1.05;
  const xMin = Math.min(...points.map((p) => p.loadKg)) * 0.8;
  const yMax = Math.max(...points.map((p) => p.velocity), intercept + slope * xMin) * 1.05;
  const x = (kg: number) => pad + ((kg - xMin) / (xMax - xMin)) * (w - 2 * pad);
  const y = (v: number) => pad + (1 - v / yMax) * (h - 2 * pad);
  return (
    <View style={{ height: h, marginVertical: 8 }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <Svg width={w} height={h}>
          <Line x1={pad} x2={w - pad} y1={y(mvt)} y2={y(mvt)} stroke={color.error} strokeDasharray="4 4" strokeWidth={1} />
          <Line
            x1={x(xMin)}
            y1={y(intercept + slope * xMin)}
            x2={x(oneRm)}
            y2={y(mvt)}
            stroke={color.accent}
            strokeWidth={2}
          />
          {points.map((p, i) => (
            <Circle key={i} cx={x(p.loadKg)} cy={y(p.velocity)} r={4.5} fill={color.text1} />
          ))}
          <Circle cx={x(oneRm)} cy={y(mvt)} r={5} fill={color.accent} />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: color.bg },
    content: { padding: 16, paddingBottom: 60, gap: 10 },
    section: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1, color: color.text3, marginTop: 6 },
    card: { backgroundColor: color.surface1, borderWidth: 1, borderColor: color.border, borderRadius: 14, padding: 14, gap: 8 },
    cardOn: { borderColor: color.accent },
    cardWarn: { borderColor: color.warning },
    cardTitle: { fontFamily: font.titleSemi, fontSize: 15, color: color.text1 },
    body: { fontFamily: font.bodyRegular, fontSize: 13, lineHeight: 19, color: color.text2 },
    hint: { fontFamily: font.bodyRegular, fontSize: 12, lineHeight: 17, color: color.text3 },
    label: { fontFamily: font.bodyMedium, fontSize: 12, color: color.text2 },
    input: {
      backgroundColor: color.surface2,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontFamily: font.bodyRegular,
      fontSize: 14,
      color: color.text1,
    },
    big: { fontFamily: font.monoSemi, fontSize: 22, minWidth: 110 },
    unit: { fontFamily: font.monoRegular, fontSize: 13, color: color.text3 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    pickRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: color.hair },
    pickName: { fontFamily: font.bodyMedium, fontSize: 14, color: color.text1 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { backgroundColor: color.surface2, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
    chipOn: { backgroundColor: withAlpha(color.accent, 0.2) },
    chipText: { fontFamily: font.monoMedium, fontSize: 12, color: color.text2 },
    chipTextOn: { color: color.accent },
    loadInput: {
      backgroundColor: color.surface2,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 5,
      width: 70,
      textAlign: 'right',
      fontFamily: font.monoSemi,
      fontSize: 15,
      color: color.text1,
    },
    rep: { backgroundColor: color.surface2, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
    repBest: { backgroundColor: withAlpha(color.success, 0.2) },
    repOut: { opacity: 0.45 },
    repText: { fontFamily: font.monoMedium, fontSize: 13, color: color.text1 },
    repTextOut: { textDecorationLine: 'line-through' },
    waiting: { fontFamily: font.bodyMedium, fontSize: 13, color: color.accent },
    smallBtn: { backgroundColor: color.surface3, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
    smallBtnText: { fontFamily: font.bodyMedium, fontSize: 13, color: color.text1 },
    result: { fontFamily: font.monoSemi, fontSize: 28, color: color.text1 },
    resultRough: { color: color.warning },
    quality: { fontFamily: font.monoMedium, fontSize: 13 },
    cta: { backgroundColor: color.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
    ctaOff: { opacity: 0.4 },
    ctaText: { fontFamily: font.titleSemi, fontSize: 15, color: color.accentFg },
    secondary: { alignItems: 'center', paddingVertical: 12 },
    secondaryText: { fontFamily: font.bodyMedium, fontSize: 14, color: color.text2 },
  }),
);
