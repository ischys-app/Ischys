# Calories without a Watch (phone only, AirPods heart rate)

Date: 2026-12-05. Owner request: "Calculate calories even if no watch is attached, only
phone. Also calculate cals if AirPods Pro 3 is connected as it calculates heart rate."
Owner asked for an autonomous run; the calls below are the builder's (Claude's).

## Today
- Calories exist only when the Apple Watch app records the workout: the Watch streams
  `cal` (builder activeEnergyBurned) → `onWatchMetrics` → `WorkoutHeader` chip, which only
  renders when `heartRate != null`.
- On finish the phone reads HR/energy from HealthKit for the window and, unless the
  Watch saved, writes its own HKWorkout via a plain `HKWorkoutBuilder` (WorkoutEntries.swift)
  with whatever energy HealthKit already held (usually none for phone-only users).
- No calorie value is stored per workout (only avg/max HR).
- Android writes `ActiveCaloriesBurnedRecord` only when `energyKcal > 0` (it's 0 phone-only).

## Goals
1. Phone-only workouts show live active calories and save them to Apple Health / Health
   Connect and to the app's own workout record (summary + history).
2. On iOS 26+, when AirPods Pro 3 / Powerbeats Pro 2 (or any HealthKit HR sensor) is
   connected, collect live heart rate and use it for calories via the system's
   iPhone workout session.
3. Never produce two Health workouts (see #167).

## Non-goals
- Heart rate on Android from earbuds (no phone-side API).
- Asking for age/sex for an HR formula.
- Changing the Watch path.

## Anti-goals
- Fabricating data silently: estimates are labelled ("est.") in the UI and carry an
  `estimated` metadata flag in HealthKit/Health Connect.
- Showing "0 kcal" when we can't estimate (no bodyweight): show nothing plus a hint.

## Approach (builder's call)
Three options considered: (A) MET estimate only, everywhere — simple, no HR;
(B) iPhone HKWorkoutSession on iOS 26+ with MET fallback — real HR from AirPods, rings
updated properly, but iOS 26-only and hardware-dependent; (C) HR formula (Keytel) —
needs age/sex, overestimates in lifting. **Chosen: B with A as the fallback.**

### Source selection (per workout)
- **Watch app installed and its session confirmed** (existing path) → Watch only. Unchanged.
- **Otherwise, iOS ≥ 26** → start an iPhone `HKWorkoutSession`
  (`.traditionalStrengthTraining`, `.indoor`) + `HKLiveWorkoutBuilder` with
  `HKLiveWorkoutDataSource`, on the user's Start tap (foreground). Live HR comes from any
  paired sensor (AirPods Pro 3 etc.) with no extra API.
- **Watch app installed but its session never confirms** (no Watch metrics within 30 s,
  or `startWatchApp` fails — e.g. Watch left at home) → start the phone session then.
- **Watch metrics arrive while a phone session runs** → the phone session discards its
  builder (`discardWorkout`) and the Watch becomes the source. Exactly one HKWorkout.
- **iOS < 26** → no session; MET estimate only, written with the existing save path.
- Crash/relaunch: recover via `recoverActiveWorkoutSession` if feasible in Expo; otherwise
  fall back to the existing save path on finish (document what was done).

### Calories
- Estimate: `kcal = (MET − 1) × bodyweightKg × activeHours`, MET 3.5 (Compendium 2024,
  02054), active = unpaused duration. Pure function, node-tested. Bodyweight from the
  existing setting (`ischys.bodyweightKg`, Health body mass sync). Same formula Wear uses.
- Live value: builder `activeEnergyBurned` when the session has heart rate **and** that
  value is ≥ 50 % of the estimate for the elapsed time; otherwise the estimate. Once a
  workout switches to the builder value it doesn't flip back unless HR disappears for
  > 2 min (avoid flicker). Pure, node-tested selection rule.
- Saved value: same rule on the final totals. Builder path saves via
  `endCollection` + `finishWorkout`; if the estimate is used, add one active-energy sample
  over the active span flagged `ischys_estimated=1` (and don't also keep a conflicting
  builder sample — builder handles its own; we only add when builder yields too little).
- Handle `finishWorkout` returning nil workout + nil error (iOS 26.4+ bug, mostly while
  locked): treat as failure and fall back to the existing `WorkoutEntries.save` path.
- Store `active_kcal` (REAL, nullable) and `kcal_estimated` (0/1) on `workouts`
  (new migration). Watch-recorded workouts store the Watch's value too.
- Fix the side issue found in research: the phone's finish-time energy read must not copy
  the iPhone's own step-based Move energy back as an Ischys sample — read only samples from
  the workout's own source (Watch/session), or use our computed value.

### Android
- Pass the MET estimate as `energyKcal` into the existing `WorkoutEntries.save()` when
  no Wear session supplied energy; record method stays as today, metadata marks estimate.
  Show the same header chip + summary.

### UI (designs first)
- Workout header: the calorie chip shows without HR (flame + "123 kcal", "est." suffix
  when estimated). HR chip shows when any HR source is live (AirPods), same as Watch.
- Summary + history detail: "Active calories" stat (with "est." when estimated).
- No bodyweight set: no chip; Summary shows a small "Set your bodyweight to estimate
  calories" link to Settings.
- Health screen: copy updated to mention AirPods / heart-rate sensors; Info.plist
  `NSHealthShareUsageDescription` reworded likewise (localized).
- First iOS 26 phone session: the system's "access workout data while locked" prompt —
  no custom UI, but if denied we show duration only (and estimate).

## Verification
Node tests (estimate, selection rule, source selection), tsc, full suite, iOS simulator
(iOS 26 runtime) run of a phone-only workout: session starts, chip shows estimated kcal,
finish saves one HKWorkout with energy to the simulator's Health, summary shows kcal.
Watch-paired simulator pair if available. Android emulator build. Real-hardware-only items
(AirPods HR, locked behaviour, finishWorkout nil bug, ring merge) go on the owner's
TestFlight checklist.
