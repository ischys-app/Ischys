// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_silly_riptide.sql';
import m0001 from './0001_add_bodyweight_kg.sql';
import m0002 from './0002_add_routine_superset_group.sql';
import m0003 from './0003_add_body_measurements.sql';
import m0004 from './0004_add_set_effort.sql';
import m0005 from './0005_add_workout_health_entry.sql';
import m0006 from './0006_add_pr_backfill_version.sql';
import m0007 from './0007_add_settings_appearance.sql';
import m0008 from './0008_add_profiles.sql';
import m0009 from './0009_add_settings_keep_exercise_notes.sql';
import m0010 from './0010_add_favorite_exercises.sql';
import m0011 from './0011_add_workout_active_kcal.sql';
import m0012 from './0012_add_settings_body_figure.sql';
import m0013 from './0013_rename_bulgarian_split_squats.sql';
import m0014 from './0014_add_history_indexes.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006,
m0007,
m0008,
m0009,
m0010,
m0011,
m0012,
m0013,
m0014
    }
  }
  