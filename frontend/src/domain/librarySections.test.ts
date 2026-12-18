/** Run with: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ALL, FAVOURITES, buildSections, emptyState, filterLibrary, showFavouritesChip, visibleExercises, withFavourite } from './librarySections.ts';

const ex = (id: string, name = id) => ({ id, name });
const list = [ex('a', 'Bench Press'), ex('b', 'Arnold Press'), ex('c', 'Curl'), ex('d', 'Face Pull')];
const titles = { favourites: 'FAVOURITES', yourLifts: 'YOUR LIFTS' };
const NOW = Date.UTC(2026, 11, 5);
const usage = new Map([['c', { sessions: 5, lastAt: NOW - 86400000 }]]);
const base = { exercises: list, filter: ALL, query: '', favouriteIds: new Set(['d', 'a']), usage, now: NOW, lang: 'en' as const, titles };
const titlesOf = (s: { title: string }[]) => s.map((x) => x.title);

test('browsing All with no search: Favourites A–Z, then Your lifts, then letters', () => {
  const s = buildSections(base);
  assert.deepEqual(titlesOf(s), ['FAVOURITES', 'YOUR LIFTS', 'A', 'B', 'C', 'F']);
  assert.deepEqual(s[0].data.map((e) => e.id), ['a', 'd']); // Bench Press, Face Pull
  assert.deepEqual(s[1].data.map((e) => e.id), ['c']);
});

test('a favourite also stays in Your lifts and in its letter', () => {
  const s = buildSections({ ...base, favouriteIds: new Set(['c']) });
  assert.deepEqual(s[0].data.map((e) => e.id), ['c']);
  assert.deepEqual(s[1].data.map((e) => e.id), ['c']);
  assert.ok(s.find((x) => x.title === 'C')!.data.some((e) => e.id === 'c'));
});

test('no favourites: no Favourites section', () => {
  assert.deepEqual(titlesOf(buildSections({ ...base, favouriteIds: new Set() })).slice(0, 1), ['YOUR LIFTS']);
});

test('a search, a category or the Favourites filter drops both shortcut sections', () => {
  for (const o of [{ query: 'press' }, { filter: 'cat-1' }, { filter: FAVOURITES }]) {
    assert.deepEqual(titlesOf(buildSections({ ...base, ...o })), ['A', 'B', 'C', 'F'], JSON.stringify(o));
  }
});

test('the Favourites filter keeps only favourites; other filters keep everything', () => {
  assert.deepEqual(visibleExercises(list, FAVOURITES, new Set(['d', 'a'])).map((e) => e.id), ['a', 'd']);
  assert.equal(visibleExercises(list, ALL, new Set(['d'])).length, 4);
  assert.equal(visibleExercises(list, 'cat-1', new Set(['d'])).length, 4);
});

test('the chip shows with a favourite, and stays while its filter is on', () => {
  assert.equal(showFavouritesChip(0, ALL), false);
  assert.equal(showFavouritesChip(1, ALL), true);
  assert.equal(showFavouritesChip(0, FAVOURITES), true);
});

test('empty states', () => {
  assert.equal(emptyState({ filter: ALL, query: '', count: 3, loading: false }), null);
  assert.equal(emptyState({ filter: ALL, query: '', count: 0, loading: true }), null);
  assert.deepEqual(emptyState({ filter: FAVOURITES, query: 'zz', count: 0, loading: false }), { kind: 'noFavMatch', query: 'zz' });
  assert.deepEqual(emptyState({ filter: FAVOURITES, query: '', count: 0, loading: false }), { kind: 'noFavourites' });
  assert.deepEqual(emptyState({ filter: ALL, query: 'zz', count: 0, loading: false }), { kind: 'noMatch', query: 'zz' });
  assert.deepEqual(emptyState({ filter: 'cat-1', query: '', count: 0, loading: false }), { kind: 'noneFound' });
});

test('withFavourite returns a new set with the id on or off', () => {
  const before = new Set(['a']);
  assert.deepEqual([...withFavourite(before, 'b', true)].sort(), ['a', 'b']);
  assert.deepEqual([...withFavourite(before, 'a', false)], []);
  assert.deepEqual([...before], ['a']);
});

test('sections built from a snapshot do not move when the live set changes', () => {
  // The screen passes the snapshot; unstarring live must not reshape it.
  const snapshot = new Set(['a', 'd']);
  const live = withFavourite(snapshot, 'a', false);
  const s = buildSections({ ...base, favouriteIds: snapshot });
  assert.deepEqual(s[0].data.map((e) => e.id), ['a', 'd']);
  assert.equal(live.has('a'), false);
});

test('search keeps the same letter section when shortcuts disappear', () => {
  const initial = buildSections(base);
  const searched = buildSections({ ...base, query: 'bench', exercises: [list[0]] });
  assert.equal(searched[0].key, initial.find((x) => x.title === 'B')!.key);
  assert.equal(new Set(initial.map((x) => x.key)).size, initial.length);
});

test('successive picker searches reuse rows and respect favourites and categories', () => {
  const bench = {
    id: 'a', name: '卧推', englishName: 'Bench Press', initials: 'BP',
    equipment: 'barbell', kind: 'weighted' as const,
    category: { id: 'chest', name: '胸', englishName: 'Chest' },
  };
  const other = { ...bench, id: 'b', name: '推举', englishName: 'Shoulder Press', category: null };
  const catalog = [bench, other];
  const favs = new Set(['b']);
  assert.equal(filterLibrary(catalog, ALL, favs, '卧')[0], bench);
  assert.deepEqual(filterLibrary(catalog, 'chest', favs, 'press'), [bench]);
  assert.deepEqual(filterLibrary(catalog, FAVOURITES, favs, '推'), [other]);
  assert.deepEqual(filterLibrary(catalog, ALL, favs, 'zzz'), []);
  assert.deepEqual(filterLibrary(catalog, ALL, favs, ''), [bench, other]);
});
