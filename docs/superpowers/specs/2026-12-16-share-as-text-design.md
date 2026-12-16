# Share workouts as text (#181)

Part of epic #184 (AI support). Designs: the owner's Design project, `project/design_handoff_share_as_text/` (STX-01 … STX-04, README). The designs and their README are the source of truth for every visual value; this doc covers intent, scope and behaviour.

## Intent

Let someone send their training to any chat, notes or AI app in two taps, and ask for feedback, with no API key and nothing leaving the phone until they choose where it goes. Suggested by a user in #167. It is also the history formatter the built-in coach (#183) will read.

## Goals

- Share a range of workouts as plain text: Today, This week, This month (History tab).
- Share one workout as text from the Share workout sheet (Summary), next to today's image card.
- Copy to the clipboard or hand to the system share sheet.
- Text that both people and AI models read easily, in the app's language and the user's weight unit.

## Non-goals

- Custom date ranges, routines, body measurements or Health data in the text.
- Importing anything back (that is #182).
- Any AI wording, branding or prompts in the app.

## Anti-goals

- Anything leaves the phone without the user picking where it goes.
- The text says something different from what the app shows (units, PRs, set types).

## Approaches considered

1. **Entry point on the History tab** (picked, with 4): a header button opens a range sheet. Where the history lives; one place for ranges.
2. **A third format under Settings → Export**: no new UI, but buried and reads like a backup. Dropped.
3. **Only per-workout from the Summary**: misses the week/month review that motivated the request. Dropped as the only entry.
4. **Image / Text switch on the existing Share workout sheet** (picked, alongside 1): one session right after finishing.

Owner approved all five design pages on 2026-12-16, including STX-04.

## Behaviour

**Ranges** (local time, all ending now, completed workouts of the active profile only):
- Today: since 00:00 today. This week: since Monday 00:00 (ISO week, as History groups). This month: since the 1st, 00:00.
- The sheet opens on Today if it holds a workout, else This week, else This month (it can still show 0).
- Each range button shows its count. An empty range shows the empty state and disables Copy and Share.

**Copy**: clipboard, light haptic, "Copied" toast 1600 ms. **Share**: `Share.share({ message })`.

**Summary sheet**: an Image / Text switch at the top. Image is today's card, unchanged, and the default. Text shows the same format for that workout and swaps Save image for Copy.

**Text format** (exact shape in the README):
- Header: `Ischys · <Today | This week | month name>`, the date span and count, and a one-line set legend. The one-workout version has just the date and legend.
- Workouts oldest first: `## <date> · <name> · <duration>`, then the workout note if any.
- Each exercise: its display name (catalog names translated, as in the app), its note if any, then done sets only, one per line: set label (W, D, F, or the working-set number), weight with unit or `bodyweight` (plus added load), `× reps`, then `· RPE n` and `· PR` when present.
- Weights in the user's unit, numbers and dates in the app language; the legend and labels are translated in every shipped language.

## Constraints

- Local-first: reads the on-device database only.
- **Copy needs `expo-clipboard`**, a new native module: the next iOS and Android builds must be native rebuilds (prebuild), not an OTA-only change.
- New strings go through the existing translation workflow for every shipped language.
- Light and dark from `color.*` tokens, nothing hard-coded.

## Left to the builder

- Where the formatter and range queries live (pure formatter in `src/domain/`, tested; query in `src/data/`), reusing `gatherCompleted`'s shape.
- How the History header lays out the count and the new button.
- Test cases for the formatter: units, bodyweight with and without load, set labels, RPE/PR/notes present and absent, empty range, ranges at midnight / Monday / the 1st.
