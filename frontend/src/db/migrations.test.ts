/** Run with: npm test. Runs the real migration SQL in node:sqlite; no Expo involved. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const DIR = join(import.meta.dirname, '..', '..', 'drizzle');
const journal = JSON.parse(readFileSync(join(DIR, 'meta', '_journal.json'), 'utf8')) as { entries: { idx: number; tag: string }[] };
const tags = journal.entries.map((e) => e.tag);

test('journal, migrations.js and the .sql files list the same migrations in order', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.sql')).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual(tags, files);
  assert.deepEqual(journal.entries.map((e) => e.idx), tags.map((_, i) => i));
  const js = readFileSync(join(DIR, 'migrations.js'), 'utf8');
  tags.forEach((tag, i) => {
    const m = `m${String(i).padStart(4, '0')}`;
    assert.ok(js.includes(`import ${m} from './${tag}.sql';`), `${tag} not imported as ${m}`);
    assert.match(js, new RegExp(`\\b${m}\\b[,\\s]*(\\n|})`), `${m} not registered`);
  });
});

function migrated(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const tag of tags) {
    for (const stmt of readFileSync(join(DIR, `${tag}.sql`), 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) db.exec(stmt);
    }
  }
  return db;
}

test('a favourite must name an existing exercise and goes when the exercise does', () => {
  const db = migrated();
  db.exec(`INSERT INTO exercises (id, name) VALUES ('e1', 'Row')`);
  db.exec(`INSERT INTO favorite_exercises (exercise_id, created_at) VALUES ('e1', 1)`);
  assert.throws(() => db.exec(`INSERT INTO favorite_exercises (exercise_id, created_at) VALUES ('nope', 1)`));
  db.exec(`DELETE FROM exercises WHERE id = 'e1'`);
  assert.equal((db.prepare('SELECT count(*) AS n FROM favorite_exercises').get() as { n: number }).n, 0);
});

test('workouts get active_kcal (nullable) and kcal_estimated (0 by default)', () => {
  const db = migrated();
  db.exec(`INSERT INTO workouts (id, started_at) VALUES ('w1', 1)`);
  const row = db.prepare(`SELECT active_kcal, kcal_estimated FROM workouts WHERE id = 'w1'`).get() as {
    active_kcal: number | null;
    kcal_estimated: number;
  };
  assert.equal(row.active_kcal, null);
  assert.equal(row.kcal_estimated, 0);
});

test('the calorie migration is registered as m0011', () => {
  assert.ok(tags.includes('0011_add_workout_active_kcal'));
  assert.match(readFileSync(join(DIR, 'migrations.js'), 'utf8'), /import m0011 from '\.\/0011_add_workout_active_kcal\.sql';/);
});

test('the Bulgarian split squats are renamed in a seeded file, unless the user renamed them', () => {
  const DUMBBELL = 'a46d64e439a853ae9e329b83bc91278b';
  const BARBELL = '4b2c877b9875515c9ad402240b7f725f';
  const SMITH = '877a73b4caf15ae589810280c1d139e1';
  const last = '0013_rename_bulgarian_split_squats';
  const db = new DatabaseSync(':memory:');
  const run = (tag: string) => {
    for (const stmt of readFileSync(join(DIR, `${tag}.sql`), 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) db.exec(stmt);
    }
  };
  for (const tag of tags.slice(0, tags.indexOf(last))) run(tag);
  db.exec(`INSERT INTO exercises (id, name, initials, is_custom) VALUES
    ('${DUMBBELL}', 'Split Squat with Dumbbells', 'SS', 0),
    ('${BARBELL}', 'My one-leg squat', 'MO', 0),
    ('${SMITH}', 'Smith Single-Leg Split Squat', 'SS', 0),
    ('mine', 'One Leg Barbell Squat', 'OL', 1)`);
  run(last);
  const row = (id: string) => db.prepare('SELECT name, initials FROM exercises WHERE id = ?').get(id) as { name: string; initials: string };
  assert.deepEqual({ ...row(DUMBBELL) }, { name: 'Bulgarian Split Squat', initials: 'BS' });
  assert.deepEqual({ ...row(SMITH) }, { name: 'Smith Machine Bulgarian Split Squat', initials: 'SM' });
  assert.deepEqual({ ...row(BARBELL) }, { name: 'My one-leg squat', initials: 'MO' });
  assert.deepEqual({ ...row('mine') }, { name: 'One Leg Barbell Squat', initials: 'OL' });
  // The names are the catalog's, so a new file and an old one agree.
  const catalog = JSON.parse(readFileSync(join(DIR, '..', 'assets', 'catalog', 'catalog.json'), 'utf8')) as { exercises: { id: string; name: string; initials: string }[] };
  for (const id of [DUMBBELL, SMITH]) {
    const c = catalog.exercises.find((e) => e.id === id)!;
    assert.deepEqual({ ...row(id) }, { name: c.name, initials: c.initials });
  }
});

test('the history indexes are added to a file with data in it, change none of it, and are used', () => {
  const last = '0014_add_history_indexes';
  const db = new DatabaseSync(':memory:');
  const run = (tag: string) => {
    for (const stmt of readFileSync(join(DIR, `${tag}.sql`), 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) db.exec(stmt);
    }
  };
  for (const tag of tags.slice(0, tags.indexOf(last))) run(tag);
  db.exec(`
    INSERT INTO exercises (id, name) VALUES ('e1', 'Row');
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
      INSERT INTO workouts (id, status, started_at) SELECT 'w' || i, 'completed', i FROM n;
    INSERT INTO workout_exercises (id, workout_id, exercise_id, note) SELECT 'we' || id, id, 'e1', 'n' FROM workouts;
    INSERT INTO workout_sets (id, workout_exercise_id, weight, reps, done) SELECT 's' || id, id, 82.5, 5, 1 FROM workout_exercises;
  `);
  const dump = () =>
    ['workouts', 'workout_exercises', 'workout_sets'].map((t) => db.prepare(`SELECT rowid, * FROM ${t} ORDER BY rowid`).all());
  const before = dump();
  run(last);
  assert.deepEqual(dump(), before);

  const plan = (sql: string) =>
    (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join('\n');
  assert.match(plan(`SELECT * FROM workout_sets WHERE workout_exercise_id = 'x'`), /USING INDEX workout_sets_workout_exercise_id/);
  assert.match(plan(`SELECT * FROM workout_exercises WHERE workout_id = 'x'`), /USING INDEX workout_exercises_workout_id/);
  assert.match(plan(`SELECT * FROM workout_exercises WHERE exercise_id = 'x'`), /USING INDEX workout_exercises_exercise_id/);
  assert.match(
    plan(`SELECT * FROM workouts WHERE status = 'completed' ORDER BY started_at DESC, id DESC LIMIT 50`),
    /USING INDEX workouts_status_started_at/,
  );
});
