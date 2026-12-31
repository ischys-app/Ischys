// Polyfill crypto.getRandomValues before anything (uuid v4 in the local repo
// needs it; React Native/Hermes doesn't provide it natively). Must be first.
import 'react-native-get-random-values';
// Resolve the UI language before any screen module renders text.
import '../src/i18n';

import {
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
  JetBrainsMono_700Bold,
} from '@expo-google-fonts/jetbrains-mono';
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider as NavigationTheme } from 'expo-router';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AboveNavigationBar } from '../src/components/AboveNavigationBar';
import { FinishWorkoutFirstSheet } from '../src/components/FinishWorkoutFirstSheet';
import { ProfileSwitcher } from '../src/components/ProfileSwitcher';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { WatchAction } from '../modules/health';
import * as LiveActivity from '../modules/live-activity';
import { discardWorkout, finishWorkout, listWorkouts } from '../src/api/workouts';
import { beginWorkout } from '../src/lib/startWorkoutFlow';
import { getThemeId } from '../src/lib/themePref';
import { useLocalDbBootstrap } from '../src/db/bootstrap';
import { usePrFlagBackfill } from '../src/data/prBackfill';
import { applyPendingCardActions, reconcileCardOnLaunch } from '../src/lib/liveActivityBridge';
import {
  askForMissingHealthAccess,
  consumeWatchActions,
  discardWorkoutCalories,
  dropWorkoutCalories,
  endWorkoutCalories,
  ensureWatchSaveListener,
  onWatchAction,
  pushStartWatchState,
  pushWatchState,
  removeWatchDuplicates,
  settleLateWatchSaves,
  setWatchThemeId,
  syncFinishedWorkout,
  workoutCalories,
} from '../src/lib/healthSync';
import { isOwnerActive, PROFILES_ENABLED, useActiveProfile } from '../src/lib/activeProfile';
import { takeRouteAfterSwitch } from '../src/lib/finishWorkoutFirst';
import { forgetActiveWorkout } from '../src/lib/activeWorkout';
import { clearRest } from '../src/lib/restSession';
import { alertWhenActive } from '../src/lib/whenActive';
import { saveSummary } from '../src/lib/summaryCache';
import {
  completesWorkout,
  finishRequestId,
  finishVerdict,
  notifyWatchFinished,
  routeWatchFinish,
  screenHoldsWatchFinish,
} from '../src/lib/watchFinish';
import { parseServerDate } from '../src/lib/serverTime';
import { watchStartTime } from '../src/lib/watchStartTime';
import { color } from '../src/theme/tokens';
import { ThemeProvider, useThemed } from '../src/theme/ThemeProvider';
import { t } from '../src/i18n';

/**
 * Live Activity taps are drained here, not in the workout screen: an intent can
 * cold-launch the app in the background, and that launch starts at the root
 * route with no workout screen mounted to receive them.
 *
 * Not before `dbReady`: both read the database, which is the owner's until
 * launch has opened the profile the app starts in (#117). Taps wait in the
 * native queue meanwhile.
 */
function useLiveActivityActions(dbReady: boolean) {
  useEffect(() => {
    if (!dbReady) return;
    void reconcileCardOnLaunch();
    void applyPendingCardActions(); // taps that launched us, or landed while away

    const tapped = LiveActivity.addActionListener(() => void applyPendingCardActions());
    const resumed = AppState.addEventListener('change', (state) => {
      if (state === 'active') void applyPendingCardActions();
    });
    return () => {
      tapped.remove();
      resumed.remove();
    };
  }, [dbReady]);
}

/**
 * Starting a workout from the Watch's Start screen, handled at the root so it
 * works from any tab — not just Home. Starts by routine id directly (no lookup
 * that could miss) and navigates into the workout, which then mirrors to the
 * Watch. Other Watch actions (log set, rest…) are handled by the workout screen.
 *
 * Not before `dbReady`, for the same reason as the Live Activity: it answers
 * from the database. Live delivery only starts at the drain in `useWatchFinish`,
 * which waits too, so nothing arrives unheard.
 */
function useWatchStart(dbReady: boolean) {
  useEffect(() => {
    if (!dbReady) return;
    // Launched into someone else's profile: the Watch may still show the
    // owner's routines from last time, and Home may never mount to say
    // otherwise. With the owner active nothing changes (#117).
    if (!isOwnerActive()) void pushStartWatchState();
    return onWatchAction((a) => {
      // The Watch's Start screen asking for the routine list. Answered here
      // and not on Home, because the Watch app can be opened with the phone
      // app closed: iOS relaunches it at the root route, where Home never
      // mounts and so never pushes. That is why opening the Watch app on its
      // own showed "No routines yet" until a workout had been run.
      //
      // A mounted workout screen owns the Watch state and answers this
      // itself; `pushStartWatchState` stands down while a workout runs. For
      // anyone but the phone's owner the answer is the off state (#117).
      if (a.action === 'requestState') {
        void pushStartWatchState();
        return;
      }
      if (a.action !== 'startEmpty' && a.action !== 'startRoutine') return;
      // A stale Start screen tapped while someone else's profile is active:
      // the Watch starts the owner's workouts only (#117).
      if (!isOwnerActive()) return;
      void (async () => {
        try {
          // One workout at a time (startGuard.ts). A start can arrive with
          // one already running — tapped twice, or a Watch that never heard
          // the first had begun. The one there is is opened instead; its
          // screen puts the wrist back in it.
          const started_at = watchStartTime(a, Date.now());
          const begun = await beginWorkout(
            a.action === 'startRoutine' ? { routine_id: a.routineId, started_at } : { started_at },
            { from: 'watch' },
          );
          if (!begun) return;
          if (begun.resumed && screenHoldsWatchFinish()) return; // already on screen
          router.push(`/workout/${begun.workoutId}`);
        } catch {
          // Nothing could be started; the Watch stays on its Start screen.
        }
      })();
    });
  }, [dbReady]);
}

/**
 * Completes a workout the user finished on the Watch, when no workout screen is
 * mounted to do it.
 *
 * Finishing on the wrist asks the phone to finish. That request was only ever
 * handled inside the workout screen — so
 * finishing while the phone sat in a pocket (backgrounded and since terminated,
 * or simply backed out to Home) dropped it: the Watch showed the workout done
 * and the phone still called it active, offering to resume a workout that was
 * already over.
 *
 * Mounted screen wins when there is one — see `routeWatchFinish`. This is the
 * fallback, and deliberately does NOT navigate: it can run while the app is in
 * the background or sitting on an unrelated tab, and yanking the user to a
 * summary they didn't ask for is worse than letting them find it in History.
 *
 * A Watch that is waiting to hear how the finish went (its request carries a
 * `finishId`, #95) is told either way, and keeps recording until it is. One
 * that is not waiting has already ended its session and is told nothing.
 *
 * Not before `dbReady`: finishing writes to the database, which must be the
 * launch profile's. The Watch's messages wait in the native queue until the
 * drain below.
 */
function useWatchFinish(dbReady: boolean) {
  useEffect(() => {
    if (!dbReady) return;
    // One finish at a time: the queue drained at launch and a live message can
    // both carry the same one. Only finishes take the turn, so the Watch's
    // other messages, which all arrive here too, cannot make one be dropped.
    let applying = false;
    // `heardAt` comes with an action drained at launch: the instant from which
    // a Watch "saved" confirmation is this finish's (it can have been buffered
    // before the finish itself was applied).
    const apply = async (a: WatchAction, heardAt?: number) => {
      const action = a.action;
      if (!completesWorkout(action)) return;
      // The Watch finishes the owner's workouts only (#117). A stale Finish
      // must not end a client's; and the switch is refused while a workout
      // runs, so with someone else active the owner has none to finish.
      if (!isOwnerActive()) return;
      if (applying) return;
      applying = true;
      const finishId = finishRequestId(a);
      // Tells a waiting Watch how it went, once. Nothing is sent to one that
      // is not waiting: it would not know what to make of it.
      let told = false;
      const tellWatch = (outcome: 'finished' | 'failed') => {
        const verdict = told ? null : finishVerdict(outcome, finishId);
        if (!verdict) return;
        told = true;
        pushWatchState(verdict);
      };
      try {
        const [active] = await listWorkouts({ status: 'active', limit: 1 });
        // One drained at launch (it comes with `heardAt`) reached nobody else.
        const drained = heardAt !== undefined;
        if (routeWatchFinish(action, active?.id ?? null, drained) !== 'fallback' || !active) return;

        if (action === 'discard') {
          void LiveActivity.end();
          // Its phone session too, or an orphan one a relaunch left.
          discardWorkoutCalories(active.id);
          forgetActiveWorkout();
          clearRest(active.id);
          await discardWorkout(active.id);
          notifyWatchFinished(active.id, 'discarded');
          return;
        }

        // The write first. Everything after it belongs to a workout that is
        // over, and until the write has succeeded this one is not: taking the
        // Live Activity, the rest timer and the reopen pointer away before it
        // left a workout that failed to finish running without them.
        const finishBeganAt = Date.now();
        // The one step ahead of the write: listen for the Watch's "saved"
        // message, which it sends about now and which the Health sync below
        // would otherwise start listening for too late.
        ensureWatchSaveListener();
        let summary: Awaited<ReturnType<typeof finishWorkout>>;
        try {
          // The calories as of the finish, when this launch has been tracking
          // them (after a relaunch it has not, and nothing is stored).
          const reading =
            workoutCalories.workoutId() === active.id ? workoutCalories.finalReading(finishBeganAt) : null;
          summary = await finishWorkout(
            active.id,
            reading?.kcal != null ? { kcal: reading.kcal, estimated: reading.estimated } : null,
          );
        } catch {
          // Still active on the phone, with all of the above in place, and
          // resumable from Home. A waiting Watch is told, stays in the workout
          // and keeps recording. One that ended its session when Finish was
          // tapped is on its Start screen, and only a mounted workout screen
          // has the state to send it back (it does so, and restarts the
          // session, when the workout is opened).
          tellWatch('failed');
          // Usually in the background, woken by the Watch, maybe locked: the
          // alert waits until the user opens the app.
          alertWhenActive(
            t('workout.finishFailedTitle'),
            t('workout.finishFailedBackground'),
          );
          return;
        }
        // Stored: a waiting Watch can end its session and save its recording.
        tellWatch('finished');
        void LiveActivity.end();
        forgetActiveWorkout();
        clearRest(active.id);
        // The Watch ran the session, so it is the primary writer of the
        // HKWorkout; this verifies that save rather than duplicating it. A
        // Watch that waited saves only now, so the wait for it is longer.
        // An Apple Watch, that is: a Wear OS one has nowhere to save to, so
        // there the phone writes without waiting.
        const startedAt = parseServerDate(active.started_at);
        // Stops the phone session, for the Health sync to save or discard; no
        // step between may throw it away. With none tracked (a relaunch), any
        // orphan session is discarded, and the plain write stays the phone's
        // only writer.
        const calories = endWorkoutCalories(active.id, finishBeganAt);
        if (!Number.isNaN(startedAt)) {
          void syncFinishedWorkout(
            active.id,
            startedAt,
            finishBeganAt,
            Platform.OS === 'ios',
            heardAt ?? finishBeganAt,
            finishId != null,
            // A Wear OS watch sends what it measured instead of saving it.
            Platform.OS === 'android',
            undefined,
            calories,
          );
        } else dropWorkoutCalories(calories);
        saveSummary(active.id, summary);
        notifyWatchFinished(active.id);
      } catch {
        // Best-effort: a finish we couldn't apply leaves the workout active and
        // resumable, which is the state the user was already in. A Watch still
        // waiting on it keeps recording.
        //
        // Unless a workout screen is mounted. Reading the active workout is
        // what failed here, so this never learned the finish was the screen's
        // to complete, and the screen is completing it: it answers the Watch.
        if (!screenHoldsWatchFinish()) tellWatch('failed');
      } finally {
        applying = false;
      }
    };

    // Actions queued natively before any listener existed — the cold-launch case,
    // where WCSession can deliver before the JS bundle has subscribed.
    void (async () => {
      const { actions, heardAt } = await consumeWatchActions();
      for (const a of actions) await apply(a, heardAt);
    })();

    return onWatchAction((a) => void apply(a));
  }, [dbReady]);
}

/**
 * Takes back the phone's own Health entry for a workout whose Watch recording
 * has since arrived, so a session is not listed twice (#167), after asking for
 * any Health access the phone app has never asked about. At launch and
 * whenever the app comes to the foreground; `removeWatchDuplicates` keeps it
 * to one sweep every few minutes. Not before `dbReady`: it reads the database.
 */
function useWatchDuplicateCleanup(dbReady: boolean) {
  useEffect(() => {
    if (!dbReady) return;
    // Missing workout read access is what hides the Watch's recordings from
    // the phone, so it is asked for first: the sweep can only see with it.
    void askForMissingHealthAccess().then(() => removeWatchDuplicates());
    // Needs no read access: a Watch save heard while Health was locked.
    void settleLateWatchSaves();
    const resumed = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void removeWatchDuplicates();
      void settleLateWatchSaves();
    });
    return () => resumed.remove();
  }, [dbReady]);
}

export default function RootLayout() {
  // Migrate and seed the on-device DB, register the owner profile, and open
  // the profile to launch into (#117). The splash stays until it is ready, and
  // so does everything below that reads the database or a per-profile key.
  const dbBootstrap = useLocalDbBootstrap();
  useLiveActivityActions(dbBootstrap.ready);
  useWatchStart(dbBootstrap.ready);
  useWatchFinish(dbBootstrap.ready);
  usePrFlagBackfill(dbBootstrap.ready);
  useWatchDuplicateCleanup(dbBootstrap.ready);

  // Mirror the accent onto Watch pushes for the rest of the session.
  useEffect(() => {
    void getThemeId().then(setWatchThemeId);
  }, []);

  // The haptic preference, weight unit and effort mode are primed at launch
  // (db/bootstrap.ts), before the UI is ready.

  const [fontsLoaded] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
    JetBrainsMono_700Bold,
  });

  if (!fontsLoaded || !dbBootstrap.ready) {
    return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <ThemeProvider>
        <AboveNavigationBar>
          <NavigationBackground>
            <AppStack />
          </NavigationBackground>
          {/* One switcher sheet for every way in (#117, P2). */}
          {PROFILES_ENABLED && <ProfileSwitcher />}
          {/* "Finish ‹First›'s workout first" (P6), for a switch refused mid-workout. */}
          {PROFILES_ENABLED && <FinishWorkoutFirstSheet />}
        </AboveNavigationBar>
      </ThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * What shows behind the screens while one slides over another: the rounded
 * corners of the moving one. The navigator's own default there is near-white,
 * whatever the appearance.
 */
function NavigationBackground({ children }: { children: ReactNode }) {
  const scheme = useThemed();
  const bg = color.bg;
  const theme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: bg } };
  }, [scheme, bg]);
  return <NavigationTheme value={theme}>{children}</NavigationTheme>;
}

/**
 * After a profile switch, closes every screen open above the tabs: they hold
 * the previous profile's data (#117). The tabs remount on the same epoch
 * (app/(tabs)/_layout.tsx) and keep the selected tab.
 */
function useDismissOnProfileSwitch() {
  const { epoch } = useActiveProfile();
  const seen = useRef(epoch);
  useEffect(() => {
    if (seen.current === epoch) return;
    seen.current = epoch;
    if (router.canDismiss()) router.dismissAll();
    // "Go to workout" (P6) switched into the workout's profile to reach it.
    const next = takeRouteAfterSwitch();
    if (next) router.push(next);
  }, [epoch]);
}

/**
 * The navigator, inside ThemeProvider so the screen background follows the
 * appearance: `contentStyle` is read again on every theme change.
 */
function AppStack() {
  useThemed();
  useDismissOnProfileSwitch();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.bg },
      }}
    >
      <Stack.Screen
        name="exercise-library"
        options={{
          presentation: 'modal',
          headerShown: false,
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="exercise/new"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="exercise/[id]"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="summary/[id]"
        options={{
          headerShown: false,
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="workout/edit/[id]"
        options={{
          headerShown: false,
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="routine/[id]"
        options={{
          headerShown: false,
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="routine/reorder"
        options={{
          headerShown: false,
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="routine/view/[id]"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="settings"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="health"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="import"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="measurements"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="measurement/[metric]"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="muscle-map"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="one-rep-max"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="plates"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="profiles/index"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="profiles/[id]"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="profiles/new"
        options={{
          headerShown: false,
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
      <Stack.Screen
        name="merge-duplicates"
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: color.bg },
        }}
      />
    </Stack>
  );
}
