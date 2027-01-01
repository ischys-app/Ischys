# Velocity-based training (RepOne sensor)

Adds velocity-based training (VBT) to Ischys with the [RepOne](https://www.reponestrength.com/) bar-speed sensor: sensor reps fill sets, speed is shown per set, and the exercise charts gain velocity-based 1RM and same-weight comparisons. Everything is opt-in: with no sensor connected, Ischys looks and behaves as before.

## Licence: please read first

Ischys is MIT. The RepOne BLE protocol (`src/velocity/protocol.ts`: service and characteristic UUIDs and the rep packet layout) is derived from [RepOnePersonal](https://github.com/squatsandsciencelabs/RepOnePersonal), which is licensed [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). That licence does not allow commercial use, so this code can't simply be relicensed as MIT. Before merging, the maintainers would need to decide whether that is acceptable, ask Squats & Science Labs for permission, or have the protocol layer reimplemented independently. Everything else in `src/velocity/` is original work and can be MIT.

## What it does

**During a workout**
- A **sensor strip** at the top of an active workout shows sensor status (tap it to connect), a **Record** button, and, while a set is filling, a countdown to the end-set timeout (tap it to end the set now).
- **Reps fill the next set.** Each sensor rep goes into the set Ischys already treats as next (`src/lib/nextSet.ts`, superset-aware), and the rep count is written through the screen's own `editReps`.
- **End-set timeout** (default 30 s, set on the sensor screen). When no rep comes for that long, the set is ticked through the screen's own `toggleDone`, so the rest timer, effort prompt, Live Activity and Watch behave as if it was ticked by hand.
- **Under each set:**
  - first line: best mean velocity (coloured by velocity loss), ROM and loss %;
  - second line: average, peak-end, peak velocity and PKH %.
  - Invalid reps are ignored, using RepOne's rule.
  - **Tap a rep chip** to leave a rep out (a setup move the sensor counted). The set's rep count, speed, velocity stop and charts all ignore it; tap again to bring it back.
  - **Tap the line or "reps ›"** for a table of every rep: mean and peak speed, ROM, PKH, time, loss, and seconds from the first rep.
- **Last time at this weight:** before a set, a note shows the speed from the last session at the same weight (warm-ups compared with warm-ups).
- **Readiness note:** today's speed compared with the last 6 weeks at the same weight, or with the lift's load-velocity profile. Warm-ups count too.
- **New tested 1RM:** a done working set of 1+ reps heavier than the lift's tested 1RM becomes the new one, marked "NEW 1RM" under the set. Only the heaviest per exercise per workout counts; unticking or lightening the set removes it again.
- **Velocity stop:** a buzz and a "RACK IT" banner once speed drops a set % from the set's fastest rep, or falls under a speed floor. It can also end the set by itself. Warm-ups never trigger it.

**Camera and video**
- **Camera** (`/velocity/camera`): records the next set with a live overlay, stops by itself when the set ends, and saves the video to the gallery.
- **Playback** (`/velocity/video/[setId]`): each rep's velocity appears at the moment it happened.

**Charts and tools**
- **Exercise → Charts:**
  - **Tested 1RM** card: set it by hand with a date (a meet, a max-out day) or start from the heaviest logged set; workouts move it up by themselves; every change kept in a history (long-press to remove). Est. 1RM is untouched;
  - velocity-based 1RM trend, with a minimum velocity threshold (MVT) per exercise;
  - same-weight session comparison (fastest, average and e1RM, with deltas);
  - the latest VBT 1RM test.
- **Exercise → History** and **workout summary** (tap an exercise): each set's velocity line, with the rep table.
- **Profile → Tools → VBT 1RM test:** a load ladder (~45–90% of the tested 1RM). The fastest clean rep of each set gives a linear load-velocity fit, solved at the MVT, with an R² quality check. A result is flagged as a rough guess when the heaviest set is under 75% of it or speed barely changed across loads, and cable or machine lifts get a caveat.

**Setup**
- **Settings → RepOne sensor:** connect a sensor, try a demo sensor (so the whole flow works without hardware), and set the end-set timeout and velocity stop.
- **CSV / JSON export** (Settings → export): CSV rows gain velocity columns after `rpe` (kept reps, mean velocity avg / best / first / last, loss %, peak-end, peak, ROM, PKH, and each rep's mean and peak velocity separated by `;`), blank for sets without sensor reps. JSON sets with reps gain a `velocity` object: the summary plus every rep as the sensor sent it, thrown-out and misread reps marked (`src/velocity/exportVelocity.ts`). Import reads past both; velocity isn't restored.

## Where it lives

| Path | What |
| --- | --- |
| `src/velocity/` | protocol, maths (`logic`, `history`, `oneRmTest`, `testedOneRm`, with `node --test` tests), sensor service, state, storage, workout hook, components |
| `app/velocity/` | `device`, `camera`, `one-rm-test`, `video/[setId]` screens |
| `app/workout/[id].tsx` | `useWorkoutVelocity`, `<SensorStrip>`, `setFooter` |
| `src/components/workout/ExerciseCard.tsx` | optional `setFooter` prop (renders nothing when unused) |
| `app/exercise/[id].tsx` | `<TestedOneRmCard>` before and `<VbtSection>` after the Charts tab; velocity lines in History |
| `app/summary/[id].tsx` | tap an exercise to list its sets with velocity |
| `app/settings.tsx`, `app/(tabs)/profile.tsx` | one entry each |

## Storage

- Per-set reps, videos and 1RM tests are kept in the profile database, in the `velo_sets`, `velo_1rm_tests` and `velo_tested_1rm` tables.
- The tables are created with `CREATE TABLE IF NOT EXISTS` rather than a Drizzle migration. Converting them to a migration would be straightforward if preferred.
- Set reps go out with the CSV / JSON export (see above); an import doesn't restore them. Videos and 1RM tests aren't exported.
- Device settings (timeout, velocity stop, MVT per exercise) use the expo-sqlite kv-store.

## New dependencies

- `react-native-ble-plx`: config plugin; needs a development build, not Expo Go.
- `expo-camera`
- `expo-keep-awake`

## Not done yet

- User-facing strings are English only; they are not yet in `locales/`.
- Tested in the web preview with the demo sensor; not yet on an iPhone.
