/**
 * Run with: npm test. The Lock Screen card looks its picture up by slug in the
 * widget's asset catalog, so the catalog must hold exactly the app's pictures:
 * a slug with no image shows nothing, and a stale image ships for nothing.
 */
const assert = require('node:assert/strict');
const { readdirSync, readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const FRONTEND = join(__dirname, '..');
const GROUP = join(FRONTEND, 'targets', 'ischys-widget', 'Assets.xcassets', 'ExerciseArt');

function slugs() {
  const src = readFileSync(join(FRONTEND, 'src', 'data', 'exerciseArt.generated.ts'), 'utf8');
  const line = src.split('\n').find((l) => l.startsWith('export const ART_SLUGS'));
  return JSON.parse(line.slice(line.indexOf('= ') + 2).replace(/;$/, ''));
}

test('the widget has one imageset per picture, and no others', () => {
  const sets = readdirSync(GROUP)
    .filter((e) => e.endsWith('.imageset'))
    .map((e) => e.slice(0, -'.imageset'.length))
    .sort();
  assert.deepEqual(sets, [...slugs()].sort());
});

test('every imageset has its @2x and @3x image', () => {
  for (const slug of slugs()) {
    for (const scale of [2, 3]) {
      assert.ok(existsSync(join(GROUP, `${slug}.imageset`, `${slug}@${scale}x.png`)), `${slug}@${scale}x`);
    }
  }
});

test('every still was made from the picture the app draws now', async () => {
  // A re-rendered picture keeps its slug, so names alone cannot tell a stale
  // still. The build records what each still was made from; compare it here.
  const { stillSource } = await import('./widget-art-source.mjs');
  const manifest = JSON.parse(readFileSync(join(__dirname, 'widget-art.manifest.json'), 'utf8'));
  const src = readFileSync(join(FRONTEND, 'src', 'data', 'exerciseArt.male.generated.ts'), 'utf8');
  const line = src.split('\n').find((l) => l.startsWith('export const ART_MALE'));
  const male = JSON.parse(line.slice(line.indexOf('> = ') + 4).replace(/;$/, ''));
  const stale = slugs().filter((slug) => manifest.stills[slug] !== stillSource(male[slug], manifest.frame));
  assert.deepEqual(stale, [], 'run: node scripts/build-widget-art.mjs');
});

test('a changed picture changes what its still is made from', async () => {
  const { stillSource } = await import('./widget-art-source.mjs');
  const art = { tight: [0, 0, 10, 10], frames: [{ body: 'M0 0l1 0z', equipment: '' }, { body: 'M0 0l2 0z', equipment: 'M5 5l1 0z' }] };
  const moved = { ...art, frames: [art.frames[0], { ...art.frames[1], body: 'M0 0l3 0z' }] };
  assert.notEqual(stillSource(art, 2), stillSource(moved, 2));
  assert.notEqual(stillSource(art, 2), stillSource({ ...art, tight: [0, 0, 20, 20] }, 2));
  assert.equal(stillSource(art, 2), stillSource({ ...art, frames: [{ body: 'x', equipment: '' }, art.frames[1]] }, 2));
});
