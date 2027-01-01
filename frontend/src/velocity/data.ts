/**
 * Per-set velocity data in the current profile's database.
 *
 * A table of its own, created here with IF NOT EXISTS rather than through a
 * Drizzle migration, so the fork never collides with upstream Ischys
 * migrations. Rows are keyed by workout_sets.id; a deleted set leaves an
 * orphan row, which is harmless and never read.
 *
 * Set reps go out with the CSV / JSON export (exportVelocity.ts); an import
 * doesn't restore them.
 */
import { currentConnection } from '../db/client';
import type { VbtSet } from './history';
import type { TestPoint } from './oneRmTest';
import type { SetVideo, VelocityRep } from './logic';
import type { OneRmEntry } from './testedOneRm';

const ready = new Set<string>();

function conn() {
  const c = currentConnection();
  if (!ready.has(c.fileName)) {
    c.expo.execSync(
      `CREATE TABLE IF NOT EXISTS velo_sets (
         set_id TEXT PRIMARY KEY NOT NULL,
         reps TEXT NOT NULL DEFAULT '[]',
         video_uri TEXT,
         video_at INTEGER,
         updated_at INTEGER NOT NULL DEFAULT 0
       );
       CREATE TABLE IF NOT EXISTS velo_1rm_tests (
         id TEXT PRIMARY KEY NOT NULL,
         exercise_id TEXT NOT NULL,
         at INTEGER NOT NULL,
         mvt REAL NOT NULL,
         points TEXT NOT NULL,
         one_rm REAL NOT NULL,
         r2 REAL NOT NULL,
         confirmed_kg REAL
       );
       CREATE TABLE IF NOT EXISTS velo_tested_1rm (
         id TEXT PRIMARY KEY NOT NULL,
         exercise_id TEXT NOT NULL,
         at INTEGER NOT NULL,
         kg REAL NOT NULL,
         source TEXT NOT NULL,
         set_id TEXT,
         reps INTEGER
       );
       CREATE INDEX IF NOT EXISTS velo_tested_1rm_ex ON velo_tested_1rm (exercise_id, at);`,
    );
    ready.add(c.fileName);
  }
  return c.expo;
}

type Row = { set_id: string; reps: string; video_uri: string | null; video_at: number | null };

// --- tested 1RM ---

type OneRmRow = {
  id: string;
  exercise_id: string;
  at: number;
  kg: number;
  source: string;
  set_id: string | null;
  reps: number | null;
};

const toEntry = (r: OneRmRow): OneRmEntry => ({
  id: r.id,
  exerciseId: r.exercise_id,
  at: r.at,
  kg: r.kg,
  source: r.source === 'lift' ? 'lift' : 'manual',
  setId: r.set_id,
  reps: r.reps,
});

/** Tested-1RM history of some exercises, newest first. */
export function loadTestedOneRm(exerciseIds: readonly string[]): OneRmEntry[] {
  const ids = [...new Set(exerciseIds)].filter(Boolean);
  if (!ids.length) return [];
  return conn()
    .getAllSync<OneRmRow>(
      `SELECT id, exercise_id, at, kg, source, set_id, reps FROM velo_tested_1rm
        WHERE exercise_id IN (${ids.map(() => '?').join(',')}) ORDER BY at DESC, kg DESC`,
      ids as string[],
    )
    .map(toEntry);
}

export function addTestedOneRm(e: OneRmEntry): void {
  conn().runSync(
    `INSERT INTO velo_tested_1rm (id, exercise_id, at, kg, source, set_id, reps) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [e.id, e.exerciseId, e.at, e.kg, e.source, e.setId, e.reps],
  );
}

export function updateTestedOneRm(id: string, kg: number, reps: number | null, at?: number): void {
  if (at != null) conn().runSync(`UPDATE velo_tested_1rm SET kg = ?, reps = ?, at = ? WHERE id = ?`, [kg, reps, at, id]);
  else conn().runSync(`UPDATE velo_tested_1rm SET kg = ?, reps = ? WHERE id = ?`, [kg, reps, id]);
}

/** The heaviest done working set of one or more reps ever logged for an exercise. */
export function heaviestLifted(exerciseId: string): { kg: number; reps: number; at: number; setId: string } | null {
  const row = conn().getFirstSync<{ weight: number; reps: number; started_at: number; id: string }>(
    `SELECT s.weight, s.reps, w.started_at, s.id
       FROM workout_sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       JOIN workouts w ON w.id = we.workout_id
      WHERE we.exercise_id = ? AND s.done = 1 AND s.type <> 'warmup'
        AND s.weight > 0 AND s.reps >= 1
      ORDER BY s.weight DESC, w.started_at DESC LIMIT 1`,
    [exerciseId],
  );
  return row ? { kg: row.weight, reps: row.reps, at: row.started_at, setId: row.id } : null;
}

export function deleteTestedOneRm(id: string): void {
  conn().runSync(`DELETE FROM velo_tested_1rm WHERE id = ?`, [id]);
}

export function loadForSets(setIds: readonly string[]): {
  reps: Record<string, VelocityRep[]>;
  videos: Record<string, SetVideo>;
} {
  const reps: Record<string, VelocityRep[]> = {};
  const videos: Record<string, SetVideo> = {};
  if (setIds.length === 0) return { reps, videos };
  const db = conn();
  // SQLite caps bound parameters; chunk to be safe on long workouts.
  for (let i = 0; i < setIds.length; i += 200) {
    const chunk = setIds.slice(i, i + 200);
    const rows = db.getAllSync<Row>(
      `SELECT set_id, reps, video_uri, video_at FROM velo_sets WHERE set_id IN (${chunk.map(() => '?').join(',')})`,
      chunk as string[],
    );
    for (const r of rows) {
      try {
        const list = JSON.parse(r.reps) as VelocityRep[];
        if (list.length) reps[r.set_id] = list;
      } catch {
        // a damaged row reads as no reps
      }
      if (r.video_uri) videos[r.set_id] = { uri: r.video_uri, recordedAt: r.video_at ?? 0 };
    }
  }
  return { reps, videos };
}

/**
 * Set ids with sensor reps for one exercise in the given workouts, keyed
 * `${workoutId}|${position}` (the exercise history lists sets by position).
 */
export function velocitySetIds(exerciseId: string, workoutIds: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  const ids = [...new Set(workoutIds)].filter(Boolean);
  if (!exerciseId || !ids.length) return out;
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400);
    const rows = conn().getAllSync<{ set_id: string; position: number; workout_id: string }>(
      `SELECT s.id AS set_id, s.position, we.workout_id
         FROM velo_sets v
         JOIN workout_sets s ON s.id = v.set_id
         JOIN workout_exercises we ON we.id = s.workout_exercise_id
        WHERE we.exercise_id = ? AND we.workout_id IN (${chunk.map(() => '?').join(',')})
          AND (v.reps <> '[]' OR v.video_uri IS NOT NULL)`,
      [exerciseId, ...chunk],
    );
    for (const r of rows) out.set(`${r.workout_id}|${r.position}`, r.set_id);
  }
  return out;
}

export function saveReps(setId: string, reps: readonly VelocityRep[]): void {
  conn().runSync(
    `INSERT INTO velo_sets (set_id, reps, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(set_id) DO UPDATE SET reps = excluded.reps, updated_at = excluded.updated_at`,
    [setId, JSON.stringify(reps), Date.now()],
  );
}

type HistoryRow = {
  set_id: string;
  vreps: string;
  weight: number | null;
  reps: number | null;
  type: string;
  workout_id: string;
  started_at: number;
  exercise_id: string;
};

/**
 * Every set with sensor reps for these catalog exercises, oldest first, with
 * the set's logged weight (kg) and reps. Sets without a weight are left out.
 */
export function loadVbtHistory(exerciseIds: readonly string[], sinceMs = 0): Map<string, VbtSet[]> {
  const out = new Map<string, VbtSet[]>();
  const ids = [...new Set(exerciseIds)].filter(Boolean);
  if (ids.length === 0) return out;
  const rows = conn().getAllSync<HistoryRow>(
    `SELECT v.set_id, v.reps AS vreps, s.weight, s.reps, s.type, w.id AS workout_id, w.started_at, we.exercise_id
       FROM velo_sets v
       JOIN workout_sets s ON s.id = v.set_id
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       JOIN workouts w ON w.id = we.workout_id
      WHERE we.exercise_id IN (${ids.map(() => '?').join(',')})
        AND w.started_at >= ? AND s.weight IS NOT NULL AND v.reps <> '[]'
      ORDER BY w.started_at, we.position, s.position`,
    [...ids, sinceMs],
  );
  for (const r of rows) {
    let velReps: VelocityRep[];
    try {
      velReps = JSON.parse(r.vreps) as VelocityRep[];
    } catch {
      continue;
    }
    if (!velReps.length || r.weight == null) continue;
    const list = out.get(r.exercise_id) ?? [];
    list.push({
      setId: r.set_id,
      workoutId: r.workout_id,
      at: r.started_at,
      weightKg: r.weight,
      reps: r.reps ?? velReps.length,
      type: r.type,
      velReps,
    });
    out.set(r.exercise_id, list);
  }
  return out;
}

export type OneRmTest = {
  id: string;
  exerciseId: string;
  at: number;
  mvt: number;
  points: TestPoint[];
  oneRm: number;
  r2: number;
  /** The 1RM the user confirmed before testing (the load ladder's basis). */
  confirmedKg: number | null;
};

export function saveOneRmTest(t: OneRmTest): void {
  conn().runSync(
    `INSERT OR REPLACE INTO velo_1rm_tests (id, exercise_id, at, mvt, points, one_rm, r2, confirmed_kg)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [t.id, t.exerciseId, t.at, t.mvt, JSON.stringify(t.points), t.oneRm, t.r2, t.confirmedKg],
  );
}

/** Tests for an exercise, newest first. */
export function loadOneRmTests(exerciseId: string): OneRmTest[] {
  type R = { id: string; exercise_id: string; at: number; mvt: number; points: string; one_rm: number; r2: number; confirmed_kg: number | null };
  return conn()
    .getAllSync<R>(`SELECT * FROM velo_1rm_tests WHERE exercise_id = ? ORDER BY at DESC`, [exerciseId])
    .map((r) => {
      let points: TestPoint[] = [];
      try {
        points = JSON.parse(r.points) as TestPoint[];
      } catch {
        // keep the headline numbers
      }
      return { id: r.id, exerciseId: r.exercise_id, at: r.at, mvt: r.mvt, points, oneRm: r.one_rm, r2: r.r2, confirmedKg: r.confirmed_kg };
    });
}

export type TrainedExercise = {
  id: string;
  name: string;
  equipment: string;
  sessions: number;
  lastAt: number;
  topKg: number | null;
  /** Best Epley e1RM from working sets of 1–10 reps, kg. */
  bestE1rm: number | null;
};

/** Every exercise with at least one completed set, most recently trained first. */
export function loadTrainedExercises(): TrainedExercise[] {
  return conn().getAllSync<TrainedExercise>(
    `SELECT e.id, e.name, e.equipment,
            COUNT(DISTINCT w.id) AS sessions,
            MAX(w.started_at) AS lastAt,
            MAX(CASE WHEN s.type <> 'warmup' THEN s.weight END) AS topKg,
            MAX(CASE WHEN s.type <> 'warmup' AND s.weight > 0 AND s.reps BETWEEN 1 AND 10
                     THEN CASE WHEN s.reps = 1 THEN s.weight ELSE s.weight * (1 + s.reps / 30.0) END END) AS bestE1rm
       FROM workout_exercises we
       JOIN exercises e ON e.id = we.exercise_id
       JOIN workouts w ON w.id = we.workout_id
       JOIN workout_sets s ON s.workout_exercise_id = we.id AND s.done = 1
      GROUP BY e.id
      ORDER BY lastAt DESC`,
  );
}

export function saveVideo(setId: string, video: SetVideo | null): void {
  conn().runSync(
    `INSERT INTO velo_sets (set_id, video_uri, video_at, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(set_id) DO UPDATE SET video_uri = excluded.video_uri, video_at = excluded.video_at,
       updated_at = excluded.updated_at`,
    [setId, video?.uri ?? null, video?.recordedAt ?? null, Date.now()],
  );
}
