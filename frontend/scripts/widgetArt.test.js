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
