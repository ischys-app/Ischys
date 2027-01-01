/**
 * The bridge between the sensor and Ischys' Active Workout screen.
 *
 * Reps go into the set Ischys already calls "next" (lib/nextSet.ts), so the
 * phone, the Watch and the sensor agree on where a set goes. The set's rep
 * count is written through the screen's own `editReps`, and when the sensor
 * goes quiet for the end-set timeout the set is ticked through the screen's
 * own `toggleDone`, so the rest timer, the effort prompt, the Live Activity and
 * the Watch all behave as if the set was ticked by hand.
 */
import { useEffect, useRef, useState } from 'react';

import type { Exercise } from '../components/workout/types';
import { locateNextSet } from '../lib/nextSet';
import {
  addTestedOneRm,
  deleteTestedOneRm,
  loadForSets,
  loadTestedOneRm,
  loadVbtHistory,
  saveReps,
  updateTestedOneRm,
} from './data';
import { changesForExercise, newOneRmId as newId, type LiftedSet } from './testedOneRm';
import { lastAtWeight, readiness, type Readiness, type VbtSet } from './history';
import * as Haptics from 'expo-haptics';
import { Vibration } from 'react-native';

import { addRep, keptCount, secondsToClose, shouldClose, summarize, toggleExcluded, velocityStopHit } from './logic';
import { recordingClock } from './recordingClock';
import { sensor } from './sensor';
import { getMvt, velocityActions, velocityStore, type VelocityTarget } from './state';

type Args = {
  /** A live, stored workout is on screen (not the demo seed, not loading). */
  enabled: boolean;
  workoutId: string | null;
  exercises: Exercise[];
  unit: string;
  /** Show and store `count` reps on the set (the screen's editReps). */
  onReps: (exerciseId: string, setId: string, count: number) => void;
  /** Tick the set done (the screen's toggleDone). */
  onComplete: (exerciseId: string, setId: string) => void;
};

type Live = { exerciseId: string; setId: string };

export function useWorkoutVelocity({ enabled, workoutId, exercises, unit, onReps, onComplete }: Args) {
  const exercisesRef = useRef(exercises);
  exercisesRef.current = exercises;
  // The screen's handlers close over the render they came from; always call the latest.
  const handlers = useRef({ onReps, onComplete });
  handlers.current = { onReps, onComplete };
  const liveRef = useRef<Live | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const setLiveBoth = (l: Live | null) => {
    liveRef.current = l;
    setLive(l);
  };

  const findSet = (l: Live) => exercisesRef.current.find((e) => e.id === l.exerciseId)?.sets.find((s) => s.id === l.setId);

  // Load stored reps and videos for the sets on screen.
  const setKey = exercises.flatMap((e) => e.sets.map((s) => s.id)).join(',');
  useEffect(() => {
    if (!enabled || !setKey) return;
    try {
      const loaded = loadForSets(setKey.split(','));
      velocityStore.set((s) => ({
        // what is already in memory is newer than what was stored
        reps: { ...loaded.reps, ...s.reps },
        videos: { ...loaded.videos, ...s.videos },
      }));
    } catch {
      // no velocity data is not a reason to break the workout
    }
  }, [enabled, setKey]);

  // Sensor reps → the live set, or the next open set.
  useEffect(() => {
    if (!enabled) return;
    return sensor.onRep((rep) => {
      let target = liveRef.current;
      const liveSet = target ? findSet(target) : undefined;
      if (!target || !liveSet || liveSet.done) {
        const next = locateNextSet(exercisesRef.current);
        if (!next) return; // nothing left to log into
        target = { exerciseId: next.exercise.id, setId: next.exercise.sets[next.setIndex].id };
      }
      const reps = addRep(velocityStore.get().reps[target.setId], {
        ...rep,
        at: Date.now(),
        videoTime: recordingClock.now(),
      });
      velocityStore.set((s) => ({ reps: { ...s.reps, [target.setId]: reps } }));
      try {
        saveReps(target.setId, reps);
      } catch {
        // kept in memory for this session
      }
      setLiveBoth(target);
      handlers.current.onReps(target.exerciseId, target.setId, keptCount(reps));

      // Velocity stop: once per set, not on warm-ups.
      const st = velocityStore.get();
      const set = findSet(target);
      if (set && set.type !== 'warmup' && !st.stopped[target.setId]) {
        const why = velocityStopHit(reps, st.velocityStop);
        if (why) {
          velocityStore.set((s) => ({ stopped: { ...s.stopped, [target.setId]: why } }));
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          Vibration.vibrate([0, 400, 150, 400]);
          if (st.velocityStop.endSet) {
            const done = target;
            setLiveBoth(null);
            handlers.current.onComplete(done.exerciseId, done.setId);
          }
        }
      }
    });
  }, [enabled]);

  // End-set timeout, and letting go of a set ticked by hand.
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      const l = liveRef.current;
      if (!l) return;
      const s = findSet(l);
      if (!s || s.done) {
        setLiveBoth(null);
        return;
      }
      const t = Date.now();
      setNow(t);
      if (shouldClose(velocityStore.get().reps[l.setId], velocityStore.get().timeoutSec, t)) {
        setLiveBoth(null);
        handlers.current.onComplete(l.exerciseId, l.setId);
      }
    }, 500);
    return () => clearInterval(id);
  }, [enabled]);

  const closeNow = () => {
    const l = liveRef.current;
    if (!l || !velocityStore.get().reps[l.setId]?.length) return;
    const s = findSet(l);
    setLiveBoth(null);
    if (s && !s.done) handlers.current.onComplete(l.exerciseId, l.setId);
  };

  /**
   * Throw a rep out (a setup movement the sensor counted) or bring it back.
   * Stored with the set, and the set's rep count follows the kept reps.
   */
  const toggleRep = (setId: string, index: number) => {
    const current = velocityStore.get().reps[setId];
    if (!current?.[index]) return;
    const reps = toggleExcluded(current, index);
    velocityStore.set((s) => ({ reps: { ...s.reps, [setId]: reps } }));
    try {
      saveReps(setId, reps);
    } catch {
      // kept in memory for this session
    }
    const ex = exercisesRef.current.find((e) => e.sets.some((x) => x.id === setId));
    if (ex) handlers.current.onReps(ex.id, setId, keptCount(reps));
  };

  // Publish where the sensor and camera point, for the camera screen.
  let target: VelocityTarget | null = null;
  if (enabled) {
    const liveSet = live ? findSet(live) : undefined;
    const ex = live && liveSet && !liveSet.done ? exercises.find((e) => e.id === live.exerciseId) : undefined;
    if (ex && liveSet) {
      target = {
        workoutExerciseId: ex.id,
        setId: liveSet.id,
        exerciseName: ex.name,
        weightText: liveSet.weight || liveSet.prevWeight || '',
        unit,
        live: true,
      };
    } else {
      const next = locateNextSet(exercises);
      if (next) {
        const s = next.exercise.sets[next.setIndex];
        target = {
          workoutExerciseId: next.exercise.id,
          setId: s.id,
          exerciseName: next.exercise.name,
          weightText: s.weight || s.prevWeight || '',
          unit,
          live: false,
        };
      }
    }
  }
  const targetKey = target ? `${target.setId}|${target.weightText}|${target.live}|${target.exerciseName}|${unit}` : '';
  useEffect(() => {
    velocityStore.set({ target, workoutOpen: enabled });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, enabled]);

  // The camera calls the latest closeNow; cleared when the screen goes.
  velocityActions.closeLiveSet = closeNow;
  useEffect(
    () => () => {
      velocityActions.closeLiveSet = null;
      velocityStore.set({ target: null, workoutOpen: false });
    },
    [],
  );

  /**
   * Tested 1RM: a done working set heavier than the lift's 1RM (one rep or
   * more) becomes its new 1RM, and stops being it if the set is edited back.
   */
  const [newOneRm, setNewOneRm] = useState<Record<string, number>>({});
  const doneKey = exercises
    .map(
      (e) =>
        `${e.exerciseCatalogId}:${e.kind}:` +
        e.sets.map((s) => `${s.id}/${s.done ? 1 : 0}/${s.type}/${s.weight || s.prevWeight || ''}/${s.reps || s.prevReps || ''}`).join(';'),
    )
    .join('|');
  useEffect(() => {
    if (!enabled) return;
    const toKg = (text: string | undefined) => {
      const n = Number((text ?? '').replace(',', '.'));
      return n > 0 ? (unit === 'lb' ? n * 0.45359237 : n) : null;
    };
    const found: Record<string, number> = {};
    let changed = false;
    for (const ex of exercisesRef.current) {
      if (!ex.exerciseCatalogId || ex.kind !== 'weighted') continue;
      try {
        const entries = loadTestedOneRm([ex.exerciseCatalogId]);
        const sets: LiftedSet[] = ex.sets.map((s) => ({
          setId: s.id,
          exerciseId: ex.exerciseCatalogId!,
          kg: toKg(s.weight || s.prevWeight),
          reps: Number(s.reps || s.prevReps || 0) || 0,
          done: s.done,
          warmup: s.type === 'warmup',
          at: Date.now(),
        }));
        for (const c of changesForExercise(entries, sets)) {
          changed = true;
          if (c.kind === 'add') addTestedOneRm({ ...c.entry, id: newId() });
          else if (c.kind === 'update') updateTestedOneRm(c.id, c.kg, c.reps);
          else if (c.kind === 'remove') deleteTestedOneRm(c.id);
        }
        const ids = new Set(ex.sets.map((s) => s.id));
        for (const e of loadTestedOneRm([ex.exerciseCatalogId]))
          if (e.source === 'lift' && e.setId && ids.has(e.setId)) found[e.setId] = e.kg;
      } catch {
        // the 1RM can catch up next time; never break the workout
      }
    }
    setNewOneRm(found);
    if (changed) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      velocityStore.set((s) => ({ oneRmVersion: s.oneRmVersion + 1 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, doneKey, unit]);

  /** "★ New 1RM 182.5 kg" under the set that did it. */
  const oneRmFor = (setId: string): string | null => {
    const kg = newOneRm[setId];
    if (kg == null) return null;
    const shown = unit === 'lb' ? Math.round((kg / 0.45359237) * 10) / 10 : Math.round(kg * 100) / 100;
    return `★ NEW 1RM · ${shown} ${unit}`;
  };

  // History of the exercises on screen (last year), for the readiness and last-time notes.
  const catalogKey = exercises.map((e) => e.exerciseCatalogId ?? '').join(',');
  const [history, setHistory] = useState<Map<string, VbtSet[]>>(() => new Map());
  useEffect(() => {
    if (!enabled) return;
    try {
      setHistory(loadVbtHistory(catalogKey.split(','), Date.now() - 365 * 86_400_000));
    } catch {
      // no note rather than a broken workout
    }
  }, [enabled, catalogKey]);

  const allReps = velocityStore.use((s) => s.reps);
  /**
   * The readiness note, under each exercise's latest set with sensor reps,
   * warm-ups included: warm-ups are the same load every week, so they say how
   * the heavier sets will go before you get there.
   */
  const noteFor = (setId: string): Readiness | null => {
    if (!enabled || !workoutId) return null;
    const ex = exercises.find((e) => e.sets.some((s) => s.id === setId));
    if (!ex?.exerciseCatalogId) return null;
    const latest = [...ex.sets].reverse().find((s) => (allReps[s.id]?.length ?? 0) > 0);
    if (!latest || latest.id !== setId) return null;
    const first = latest;
    const shown = Number((first.weight || first.prevWeight || '').replace(',', '.'));
    if (!(shown > 0)) return null;
    const weightKg = unit === 'lb' ? shown * 0.45359237 : shown;
    const fastest = Math.max(...allReps[setId].map((r) => r.meanVelocity));
    const fmt = (kg: number) => `${Math.round((unit === 'lb' ? kg / 0.45359237 : kg) * 10) / 10} ${unit}`;
    return readiness(
      history.get(ex.exerciseCatalogId) ?? [],
      { workoutId, weightKg, fastest, at: Date.now(), warmup: first.type === 'warmup' },
      getMvt(ex.exerciseCatalogId),
      42,
      fmt,
    );
  };

  /**
   * Before you lift: under each exercise's next open set with a weight, what
   * the bar did the last time you lifted that weight (same kind of set).
   */
  const beforeFor = (setId: string): string | null => {
    if (!enabled || !workoutId) return null;
    const ex = exercises.find((e) => e.sets.some((s) => s.id === setId));
    if (!ex?.exerciseCatalogId) return null;
    const open = ex.sets.find((s) => !s.done && !(allReps[s.id]?.length ?? 0));
    if (!open || open.id !== setId) return null;
    const shown = Number((open.weight || open.prevWeight || '').replace(',', '.'));
    if (!(shown > 0)) return null;
    const weightKg = unit === 'lb' ? shown * 0.45359237 : shown;
    const last = lastAtWeight(history.get(ex.exerciseCatalogId) ?? [], {
      workoutId,
      weightKg,
      warmup: open.type === 'warmup',
    });
    if (!last) return null;
    const when = new Date(last.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const parts = last.sets.slice(0, 4).flatMap((s) => {
      const sum = summarize(s.velReps);
      if (!sum) return [];
      return [`${sum.best.toFixed(2)} m/s ×${keptCount(s.velReps)}${sum.lossPct != null ? ` ${sum.lossPct}%↓` : ''}`];
    });
    if (!parts.length) return null;
    const more = last.sets.length > 4 ? ` +${last.sets.length - 4}` : '';
    return `Last time at ${shown} ${unit} (${when}): ${parts.join(' · ')}${more}`;
  };

  const liveReps = live ? velocityStore.get().reps[live.setId] : undefined;
  return {
    noteFor,
    beforeFor,
    oneRmFor,
    toggleRep,
    liveSetId: live?.setId ?? null,
    secondsLeft: secondsToClose(liveReps, velocityStore.get().timeoutSec, now),
    closeNow,
  };
}
