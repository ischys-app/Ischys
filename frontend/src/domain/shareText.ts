/**
 * Workouts as plain text, for sharing to any chat, notes or AI app (#181).
 *
 * Pure: the repo hands in workouts with display-ready names; this module owns
 * the ranges (local time) and the text. Node-tested.
 */
import type { ExerciseKind, SetType } from '../api/types.ts';
import { tFor } from '../i18n/t.ts';
import type { Lang } from '../i18n/locale.ts';
import { fmtLongDay, fmtMonthNames, fmtShortDay, startOfDay, startOfIsoWeek } from '../lib/format.ts';
import { setBadge } from './setBadge.ts';
import { formatWeight, type Unit } from './units.ts';

export type ShareRange = 'today' | 'week' | 'month';
export type ShareSet = { type: SetType; weightKg: number | null; reps: number | null; done: boolean; isPr: boolean; rpe: number | null };
export type ShareExercise = { name: string; note: string | null; kind: ExerciseKind; sets: ShareSet[] };
export type ShareWorkout = { id: string; name: string; startedAt: number; durationSeconds: number; notes: string | null; exercises: ShareExercise[] };

export function rangeStart(range: ShareRange, now: Date): Date {
  if (range === 'today') return startOfDay(now);
  if (range === 'week') return startOfIsoWeek(now);
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

/** The earliest of the three starts: early in a month, the week began in the month before. */
export function earliestStart(now: Date): Date {
  const week = rangeStart('week', now);
  const month = rangeStart('month', now);
  return week < month ? week : month;
}

export function inRange(ws: ShareWorkout[], range: ShareRange, now: Date): ShareWorkout[] {
  const from = rangeStart(range, now).getTime();
  return ws.filter((w) => w.startedAt >= from).sort((a, b) => a.startedAt - b.startedAt);
}

export function defaultRange(ws: ShareWorkout[], now: Date): ShareRange {
  if (inRange(ws, 'today', now).length > 0) return 'today';
  if (inRange(ws, 'week', now).length > 0) return 'week';
  return 'month';
}

function durationText(sec: number, tr: ReturnType<typeof tFor>): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? tr('shareText.hm', { h: String(h), m: String(m).padStart(2, '0') }) : tr('shareText.m', { m: String(m) });
}

function setText(s: ShareSet, kind: ExerciseKind, unit: Unit, lang: Lang, tr: ReturnType<typeof tFor>): string | null {
  let load: string | null = null;
  if (kind === 'bodyweight') {
    load = tr('shareText.bodyweight') + (s.weightKg ? ` +${formatWeight(s.weightKg, unit, lang)}` : '');
  } else if (s.weightKg != null) {
    load = formatWeight(s.weightKg, unit, lang);
  }
  if (load === null && s.reps == null) return null;
  let text = load === null ? tr('shareText.reps', { count: s.reps as number }) : s.reps == null ? load : `${load} × ${s.reps}`;
  if (s.rpe != null) text += ` · RPE ${s.rpe}`;
  if (s.isPr) text += ' · PR';
  return text;
}

function exerciseText(e: ShareExercise, unit: Unit, lang: Lang, tr: ReturnType<typeof tFor>): string | null {
  const done = e.sets.filter((s) => s.done && (s.weightKg != null || s.reps != null || e.kind === 'bodyweight'));
  const lines: string[] = [];
  done.forEach((s, i) => {
    const text = setText(s, e.kind, unit, lang, tr);
    if (text) lines.push(`  ${setBadge(done, i).padEnd(2)} ${text}`);
  });
  if (lines.length === 0) return null;
  const head = e.note ? [e.name, tr('shareText.note', { text: e.note })] : [e.name];
  return [...head, ...lines].join('\n');
}

export function workoutText(w: ShareWorkout, unit: Unit, lang: Lang): string {
  const tr = tFor(lang);
  const head = [`## ${fmtShortDay(new Date(w.startedAt), lang)} · ${w.name} · ${durationText(w.durationSeconds, tr)}`];
  if (w.notes) head.push(tr('shareText.note', { text: w.notes }));
  const blocks = w.exercises.map((e) => exerciseText(e, unit, lang, tr)).filter((b): b is string => b !== null);
  return blocks.length ? [head.join('\n'), ...blocks].join('\n\n') : head.join('\n');
}

export function rangeText(ws: ShareWorkout[], range: ShareRange, now: Date, unit: Unit, lang: Lang): string {
  const tr = tFor(lang);
  const list = inRange(ws, range, now);
  const title = range === 'today' ? tr('shareText.today') : range === 'week' ? tr('shareText.week') : fmtMonthNames(lang)[now.getMonth()];
  const span = range === 'today' ? fmtLongDay(now, lang) : `${fmtShortDay(rangeStart(range, now), lang)} – ${fmtLongDay(now, lang)}`;
  const header = [`Ischys · ${title}`, `${span} · ${tr('shareText.workouts', { count: list.length })}`, tr('shareText.legend')].join('\n');
  return [header, ...list.map((w) => workoutText(w, unit, lang))].join('\n\n');
}

/** One workout on its own (the Share workout sheet's Text mode): a title with its date, the legend, the workout. */
export function singleWorkoutText(w: ShareWorkout, unit: Unit, lang: Lang): string {
  const tr = tFor(lang);
  const header = [`Ischys · ${fmtLongDay(new Date(w.startedAt), lang)}`, tr('shareText.legend')].join('\n');
  return `${header}\n\n${workoutText(w, unit, lang)}`;
}
