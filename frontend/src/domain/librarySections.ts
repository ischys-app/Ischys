/**
 * How the Exercise Library lays out its list: the Favourites and Your lifts
 * shortcut sections, the A–Z letters, the Favourites filter and chip, and the
 * empty states. Pure — no DB or native imports — so node --test runs it.
 *
 * The screen passes a SNAPSHOT of the favourite ids (refreshed on focus,
 * search or filter change) to `visibleExercises` / `buildSections`, and the
 * LIVE set to the rows' stars and the chip, so starring or unstarring a row
 * never makes rows jump under the finger.
 */
import type { ExerciseOut } from '../api/types.ts';
import { compareLabels, filterExercises, indexLetter } from '../data/labels.ts';
import type { Lang } from '../i18n/locale.ts';
import { rankByUsage, type ExerciseUsage } from './exerciseRanking.ts';

/** The "every category" filter. */
export const ALL = 'All';
/** The Favourites filter; cannot clash with a category id. */
export const FAVOURITES = '__favourites__';
/** How many trained lifts the shortcut section shows before it stops being one. */
export const TOP_LIFTS = 12;

export type Section<T> = { key: string; title: string; data: T[] };

/** Group by the index letter of `name` (pinyin initial under zh-Hans), letters in order. */
export function groupByLetter<T extends { name: string }>(items: readonly T[], lang: Lang): Section<T>[] {
  const byLetter = new Map<string, T[]>();
  for (const ex of items) {
    const L = indexLetter(ex.name, lang);
    const arr = byLetter.get(L) ?? [];
    arr.push(ex);
    byLetter.set(L, arr);
  }
  const cmp = compareLabels(lang);
  return [...byLetter.entries()]
    .sort(([a], [b]) => cmp(a, b))
    .map(([title, data]) => ({ key: 'letter:' + title, title, data }));
}

/** The rows a filter keeps: Favourites keeps the favourites; any other filter is applied upstream. */
export function visibleExercises<T extends { id: string }>(
  list: readonly T[],
  filter: string,
  favouriteIds: ReadonlySet<string>,
): T[] {
  return filter === FAVOURITES ? list.filter((e) => favouriteIds.has(e.id)) : [...list];
}

/** Preserve order and object identities across successive searches. */
export function filterLibrary(
  catalog: readonly ExerciseOut[],
  filter: string,
  favourites: ReadonlySet<string>,
  search: string,
): ExerciseOut[] {
  const categoryId = filter === ALL || filter === FAVOURITES ? undefined : filter;
  const rows = filterExercises(catalog, { search, categoryId });
  return filter === FAVOURITES ? visibleExercises(rows, filter, favourites) : rows;
}

/**
 * Sections for the list. Browsing All with no search: Favourites (A–Z), then
 * Your lifts, then the letters; an exercise may appear in all three. Under a
 * search, a category or the Favourites filter the user already said what they
 * want, so only the letters.
 */
export function buildSections<T extends { id: string; name: string }>(o: {
  exercises: readonly T[];
  filter: string;
  query: string;
  favouriteIds: ReadonlySet<string>;
  usage: ReadonlyMap<string, ExerciseUsage>;
  now: number;
  lang: Lang;
  titles: { favourites: string; yourLifts: string };
}): Section<T>[] {
  const letters = groupByLetter(o.exercises, o.lang);
  if (o.query || o.filter !== ALL) return letters;
  const out: Section<T>[] = [];
  const cmp = compareLabels(o.lang);
  const favourites = o.exercises.filter((e) => o.favouriteIds.has(e.id)).sort((a, b) => cmp(a.name, b.name));
  if (favourites.length > 0) out.push({ key: FAVOURITES, title: o.titles.favourites, data: favourites });
  const top = rankByUsage(o.exercises, o.usage, { now: o.now, limit: TOP_LIFTS });
  if (top.length > 0) out.push({ key: 'lifts', title: o.titles.yourLifts, data: top });
  return [...out, ...letters];
}

/** The Favourites chip shows once there is a favourite, and stays while its filter is on. */
export function showFavouritesChip(favouriteCount: number, filter: string): boolean {
  return favouriteCount > 0 || filter === FAVOURITES;
}

export type EmptyState =
  | { kind: 'noFavMatch'; query: string }
  | { kind: 'noFavourites' }
  | { kind: 'noMatch'; query: string }
  | { kind: 'noneFound' }
  | null;

export function emptyState(o: { filter: string; query: string; count: number; loading: boolean }): EmptyState {
  if (o.loading || o.count > 0) return null;
  if (o.filter === FAVOURITES) return o.query ? { kind: 'noFavMatch', query: o.query } : { kind: 'noFavourites' };
  return o.query ? { kind: 'noMatch', query: o.query } : { kind: 'noneFound' };
}

/** A new set with `id` starred or not; the input is left alone. */
export function withFavourite(ids: ReadonlySet<string>, id: string, on: boolean): Set<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}
