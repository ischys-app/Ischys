import Combine
import Foundation
import WatchKit

/// The single source of UI state for the Watch app. Everything the six screens
/// render reads from here.
///
/// The phone is the source of truth: it pushes the workout state over
/// WatchConnectivity (see `PhoneLink`), which decodes into the fields below. The
/// Watch owns only what is genuinely local — the live rest countdown tick, the
/// Crown-adjusted weight/reps before they are logged, and the live sensor
/// metrics from its own `HKWorkoutSession`.
///
/// Actions the user takes (log a set, adjust rest, end) are sent back to the
/// phone through `PhoneLink`, which the phone applies through the same JS path as
/// the Live Activity buttons. The Watch never writes to the API.
enum SetDot: Hashable {
  case done
  case active
  case pending
}

struct RoutineItem: Identifiable, Hashable {
  let id: String
  let name: String
  let initials: String
  let exerciseCount: Int
}

struct SessionSummary: Equatable {
  var routineName: String
  var dateLabel: String
  var timeLabel: String
  /// Already in `unit`.
  var volume: Int
  var unit: String
  var sets: Int
  var avgHr: Int
  var activeCal: Int
  var prs: Int
}

@MainActor
final class WorkoutModel: ObservableObject {
  static let shared = WorkoutModel()

  /// Opens off when the phone last said off (`OffMemory`), Start otherwise.
  @Published var screen: WatchScreen = OffMemory.standard.launchScreen {
    // Mirrored for WorkoutManager.start(with:), which is not main-isolated.
    didSet { WorkoutManager.sessionMayStart = screen.allowsSession }
  }
  /// The profile active on the phone, for the off screen. May be blank.
  @Published var profileName = OffMemory.standard.offFor ?? ""

  // S1 — Start
  @Published var routines: [RoutineItem] = []
  /// Set while the current exercise is part of a superset (#53).
  @Published var supersetLabel = ""

  /// Whether the paired iPhone is reachable over WatchConnectivity. Drives the
  /// S-B start state: the "Synced with iPhone" chip flips to a warning and the
  /// routine list dims, while Empty Workout stays enabled (the Watch owns the
  /// HKWorkoutSession either way and reconciles when the phone returns).
  /// Updated by `PhoneLink` on activation and reachability changes.
  @Published var phoneReachable = true

  /// The routine the user just tapped to start, while the phone spins it up
  /// (S-C · handing off). Its row holds a pending state; the others dim. Cleared
  /// once we leave the Start screen (a pushed `.session` state, or on reappear).
  @Published var pendingRoutineId: String?

  // S2 — Active Set. `weight`/`reps` are Crown-editable locally, seeded by the
  // phone and sent back on Log Set.
  @Published var exerciseName = ""
  @Published var equipment = ""
  @Published var setNum = 1
  @Published var setCount = 1
  @Published var weight = ""
  @Published var reps = ""
  @Published var prevWeight = ""
  @Published var prevReps = ""
  @Published var setDots: [SetDot] = []

  /// "kg" or "lb" — the unit `weight`, `prevWeight` and `volume` are in. The
  /// phone owns the preference and does every conversion; the numbers arrive
  /// ready to show. The Watch uses this for the labels, for the size of a Crown
  /// notch, and to tell the phone which unit a logged weight is in.
  @Published var unit = "kg"

  /// One Crown step for the weight field: 0.5 kg, or 2.5 lb — the smallest
  /// change a lb plate set or dumbbell rack can make, rather than the 1.1 lb
  /// that half a kilogram converts to.
  var weightStep: Double { unit == "lb" ? 2.5 : 0.5 }

  /// Bumped whenever `weight`/`reps` were replaced by the phone. The Crown keeps
  /// its own Double, so the Active Set view has to be told to re-seed it —
  /// without that, the display would show the new number while the next notch
  /// wrote the old one straight back.
  @Published var valueSeed = 0

  // S3 — Rest. The phone owns the rest; `restRemaining` is counted down here to
  // the end date it pushed (see "Rest countdown" below).
  @Published var resting = false
  @Published var restRemaining = 0
  @Published var restTotal = 0
  @Published var nextSetLabel = ""

  // S4 — Metrics. HR / activeCal come from the Watch session; volume / sets from
  // the phone; elapsed from the session start date.
  @Published var routineName = ""
  @Published var heartRate = 0
  @Published var activeCal = 0
  @Published var volume = 0
  @Published var setsDone = 0
  @Published var setsTotal = 0
  @Published var elapsedSec = 0

  // S6 — Summary
  @Published var summary: SessionSummary?

  // Finish (#95). The Watch asks the phone to finish and keeps recording until
  // it hears how that went; see `FinishHandshake` and "Finishing" below.
  /// Finish was tapped and the phone has not answered yet.
  @Published var finishing = false
  /// The phone could not finish the workout. Shown until acknowledged.
  @Published var finishFailed = false

  // MARK: Derived state

  /// E1 — every planned set is logged, so the Active Set page has nothing left
  /// to log and shows the end-of-workout state instead. Derived from the
  /// phone-pushed session counters. `setsTotal` is 0 until the phone reports a
  /// plan, so an empty (unplanned) workout never trips this on its own.
  var allSetsDone: Bool { setsTotal > 0 && setsDone >= setsTotal }

  /// W3 — the rest countdown's final stretch, when the banner turns warm, the
  /// countdown pulses, and Skip reads "Start set". Only meaningful while resting.
  var restFinal: Bool { resting && restRemaining <= 10 }

  // MARK: Local ticks

  private var restTimer: Timer?
  private var elapsedTimer: AnyCancellable?

  // MARK: Rest countdown

  /// When the running rest ends, as pushed by the phone. nil when not resting,
  /// or when the phone gave no end date (then the pushed seconds are shown).
  private var restEndsAt: Date?
  private var restAlarm = RestAlarm()

  /// Whether a rest-complete notification arriving now would repeat a buzz this
  /// app has just played or is about to. Read by `RestAlertMute`.
  var ownsRestBuzz: Bool { restAlarm.owns(now: Date()) }

  /// Where the elapsed clock counts from.
  ///
  /// Our `HKWorkoutSession` starts whenever the Watch app got going, which is
  /// not when the workout started — the phone can launch us seconds later, or
  /// the user can open the Watch app mid-session. Counting from the session made
  /// the Watch's elapsed disagree with the phone's, so the phone's `startedAt`
  /// wins as soon as it arrives and the session start is only the fallback until
  /// then (see `apply`).
  private var elapsedOrigin: Date?

  // MARK: Crown arbitration

  /// When the user last turned the Digital Crown. The phone is the source of
  /// truth for weight/reps, but a value yanked out from under a wrist that is
  /// mid-adjustment is worse than a value a couple of seconds stale — so a
  /// pushed edit waits for the Crown to go quiet.
  private var lastCrownEdit: Date?
  private let crownGrace: TimeInterval = 3

  /// Called by the Active Set view on a real user turn (not on a re-seed).
  func noteCrownEdit() { lastCrownEdit = Date() }

  private var crownIsBusy: Bool {
    guard let last = lastCrownEdit else { return false }
    return Date().timeIntervalSince(last) < crownGrace
  }

  /// Drives the elapsed clock while a session runs.
  func startTicking(sessionStart: Date) {
    // Only a seed: a `startedAt` already pushed by the phone is the better
    // origin and must not be thrown away by the session starting afterwards.
    if elapsedOrigin == nil { elapsedOrigin = sessionStart }
    elapsedTimer = Timer.publish(every: 1, on: .main, in: .common)
      .autoconnect()
      .sink { [weak self] _ in self?.tick() }
    tick() // Don't show 0 for the first second of a workout already underway.
  }

  func stopTicking() {
    elapsedTimer?.cancel()
    elapsedTimer = nil
    elapsedOrigin = nil
    // The session is over, so nothing keeps us running to the end of a rest —
    // and a buzz for a rest in a workout that has ended would be wrong anyway.
    restAlarm.cancel()
    restEndsAt = nil
    scheduleRestTimer()
  }

  private func tick() {
    if let start = elapsedOrigin {
      elapsedSec = max(0, Int(Date().timeIntervalSince(start)))
    }
    // A second chance for the finish timeout, should its own timer be held back.
    pollFinish()
    // A second chance for the rest's end, should its own timer be held back.
    restTick()
  }

  /// Derive the countdown from the end date and buzz if the rest just ran out.
  ///
  /// Derived, never decremented: a counter loses however long the app was not
  /// running, and the phone's pushed `restRemaining` stops arriving once its JS
  /// is suspended — the wrist used to freeze mid-countdown with the phone locked.
  private func restTick() {
    let now = Date()
    if let end = restEndsAt {
      // Rounds up, as the phone does, so the two read the same second.
      let remaining = max(0, Int(end.timeIntervalSince(now).rounded(.up)))
      if restRemaining != remaining { restRemaining = remaining }
      if resting != (remaining > 0) { resting = remaining > 0 }
      if remaining == 0 { restEndsAt = nil }
    }
    if restAlarm.poll(now: now) { playRestHaptic() }
    if restEndsAt == nil { scheduleRestTimer() }
  }

  /// One repeating timer while a rest runs, phased so that a tick lands on the
  /// end date itself: the countdown changes on the second and the buzz is not up
  /// to a second late. The active `HKWorkoutSession` keeps it firing with the
  /// wrist down.
  private func scheduleRestTimer() {
    restTimer?.invalidate()
    restTimer = nil
    guard let end = restEndsAt else { return }
    let left = end.timeIntervalSinceNow
    guard left > 0 else { return }
    let first = end.addingTimeInterval(-left.rounded(.down))
    let timer = Timer(fire: first, interval: 1, repeats: true) { [weak self] _ in
      Task { @MainActor in self?.restTick() }
    }
    RunLoop.main.add(timer, forMode: .common)
    restTimer = timer
  }

  private func playRestHaptic() {
    WKInterfaceDevice.current().play(.notification)
  }

  // MARK: Finishing

  private var finishHandshake = FinishHandshake()
  private var finishTimer: Timer?

  /// Finish was tapped, on Controls or on the all-sets-done page.
  ///
  /// The phone decides whether the workout is finished, so it is asked first
  /// and the session keeps recording until it answers. Ending here straight
  /// away, as this used to, saved a recording for a workout the phone could
  /// still fail to finish.
  func requestFinish() {
    let id = UUID().uuidString
    let start = finishHandshake.begin(
      id: id, now: Date(), phoneReachable: PhoneLink.shared.canAskNow)
    switch start {
    case .ignore:
      return
    case .endNow:
      // Out of reach: nothing would answer, so do not make the user wait for
      // nothing. The request is queued and the phone finishes when it gets it.
      WorkoutManager.shared.end()
      PhoneLink.shared.endWorkout()
    case .ask:
      finishFailed = false
      finishing = true
      scheduleFinishTimer()
      PhoneLink.shared.requestFinish(id: id)
    }
  }

  /// The phone answered a finish request (`PhoneLink`).
  func finishVerdict(_ verdict: FinishHandshake.Verdict, id: String) {
    perform(finishHandshake.verdict(verdict, id: id))
  }

  /// A finish request could not be delivered (`PhoneLink`).
  func finishUndeliverable(id: String) {
    perform(finishHandshake.undeliverable(id: id))
  }

  /// The workout was closed from the phone, or our session ended for any
  /// reason: whatever was being waited on is settled, and a "couldn't finish"
  /// for a workout that is now over has nothing left to say.
  func finishSettled() {
    finishHandshake.cancel()
    clearFinishTimer()
    finishing = false
    finishFailed = false
  }

  private func pollFinish() {
    guard finishHandshake.isWaiting else { return }
    perform(finishHandshake.poll(now: Date()))
  }

  /// Ends the recording, which takes the Watch back to Start when the session
  /// reports it has ended. With no session running (heart-rate access off)
  /// nothing would report, and the Watch sat on the finished workout's pages
  /// until the phone happened to push a new state; so leave here instead.
  ///
  /// Returns whether a recording is being saved as a result: what a phone
  /// finishing the workout is told, so that exactly one of the two writes it
  /// to Health (#167).
  @discardableResult
  func endSessionOrLeave(discard: Bool = false) -> Bool {
    if WorkoutManager.shared.isRunning {
      if discard { WorkoutManager.shared.discard() } else { WorkoutManager.shared.end() }
      return WorkoutManager.shared.savesRecording
    } else {
      finishSettled()
      stopTicking()
      screen = .start
      return false
    }
  }

  private func perform(_ step: FinishHandshake.Step) {
    switch step {
    case .none:
      return
    case .endAndSave:
      clearFinishTimer()
      finishing = false
      endSessionOrLeave()
    case .endAndQueueRequest:
      clearFinishTimer()
      finishing = false
      endSessionOrLeave()
      PhoneLink.shared.queueEndWorkout()
    case .keepRecording:
      clearFinishTimer()
      finishing = false
      finishFailed = true
      WKInterfaceDevice.current().play(.failure)
    case .queueRequest:
      // The session was ended and saved when the wait ran out. Only the
      // request is still owed to the phone.
      PhoneLink.shared.queueEndWorkout()
    }
  }

  /// One shot at the deadline. The elapsed tick polls too, but it only runs
  /// while a session does, and Finish can be tapped without one.
  private func scheduleFinishTimer() {
    clearFinishTimer()
    guard let deadline = finishHandshake.deadline else { return }
    let timer = Timer(fire: deadline, interval: 0, repeats: false) { [weak self] _ in
      Task { @MainActor in self?.finishTimerFired() }
    }
    RunLoop.main.add(timer, forMode: .common)
    finishTimer = timer
  }

  /// The timer is spent once it fires, and it can fire with the wait not over:
  /// the deadline is a wall-clock time, and a clock set back puts it in the
  /// future again (`FinishHandshake.poll` then moves it to at most a timeout
  /// away). With no session there is no elapsed tick to poll later, so arm it
  /// again for wherever the deadline now is, or "Finishing…" never comes down.
  private func finishTimerFired() {
    pollFinish()
    if finishHandshake.isWaiting { scheduleFinishTimer() }
  }

  private func clearFinishTimer() {
    finishTimer?.invalidate()
    finishTimer = nil
  }

  // MARK: Mirroring — apply the phone's pushed state

  /// Merge a decoded state snapshot from the phone. Only the fields the phone
  /// owns are overwritten; locally-edited weight/reps are replaced only when the
  /// current set changed (a new set means new seed values).
  func apply(_ s: PhoneState) {
    // The workout's own start beats our session's, and updates the clock at once
    // rather than at the next tick — otherwise the Watch shows a visibly wrong
    // elapsed for up to a second every time it joins a session already running.
    if let started = s.startedAt, started != elapsedOrigin {
      elapsedOrigin = started
      tick()
    }

    screen = s.screen
    profileName = s.screen == .off ? s.profileName : ""
    OffMemory.standard.remember(screen: s.screen, profileName: s.profileName)
    // The off screen has no controls, so a session still recording there could
    // not be stopped. Its end keeps the Watch on the off screen
    // (WorkoutManager.close).
    let manager = WorkoutManager.shared
    if s.screen.discardsSession(isRunning: manager.isRunning, isEnding: manager.isEnding) {
      WorkoutManager.shared.discard()
    }
    // Once the phone has moved us off Start, any pending hand-off is resolved.
    if s.screen != .start { pendingRoutineId = nil }
    // A "couldn't finish" belongs to the workout it was about. Once the phone
    // has moved us out of it, it must not be waiting on the next one.
    if s.screen != .session { finishFailed = false }
    // Only when the push actually carried them. Mid-workout pushes don't, and
    // overwriting here left the Start screen empty the next time it appeared.
    if let pushed = s.routines { routines = pushed }
    routineName = s.routineName
    equipment = s.equipment
    supersetLabel = s.supersetLabel
    setCount = s.setCount
    prevWeight = s.prevWeight
    prevReps = s.prevReps
    setDots = s.setDots
    nextSetLabel = s.nextSetLabel
    restTotal = s.restTotal
    volume = s.volume
    // A set logged while the session is paused resumes it (`SessionPause`).
    if s.screen == .session { WorkoutManager.shared.setsChanged(from: setsDone, to: s.setsDone) }
    setsDone = s.setsDone
    setsTotal = s.setsTotal
    summary = s.summary

    // A changed exercise/set always reseeds the Crown-editable values — a new set
    // means new seed values.
    let setChanged = s.exerciseName != exerciseName || s.setNum != setNum
    // So does an edit the phone made to the set we are already on (#30). This
    // used to be ignored entirely, so typing a weight on the phone before
    // ticking the set off left the Watch showing the old number. The one thing
    // that outranks the phone is a wrist mid-turn; that edit lands once the
    // Crown goes quiet, or when the set changes.
    let pushedEdit = !setChanged && !crownIsBusy && (s.weight != weight || s.reps != reps)
    // A unit switch replaces the number outright, Crown or no Crown: the weight
    // on screen is in the old unit, and relabelling it without replacing it
    // would show (and log) pounds as kilograms.
    let unitChanged = s.unit != nil && s.unit != unit
    if let pushedUnit = s.unit { unit = pushedUnit }
    if setChanged || pushedEdit || unitChanged {
      weight = s.weight
      reps = s.reps
      if setChanged || unitChanged { lastCrownEdit = nil }
      valueSeed &+= 1
    }
    exerciseName = s.exerciseName
    setNum = s.setNum

    // Rest is phone-authoritative: it says whether one is running and when it
    // ends. With an end date the countdown is derived from it here; without one
    // (nothing to count down to) the pushed seconds are displayed as-is.
    let now = Date()
    let end = s.resting ? s.restEndsAt : nil
    let retimed = end != restEndsAt
    restEndsAt = end
    if end == nil {
      resting = s.resting
      restRemaining = s.restRemaining
    }
    // Every push goes through the alarm, which is what makes a repeated push
    // harmless, a skip silent, and an adjusted rest buzz at its new end.
    if restAlarm.update(resting: s.resting, endsAt: s.restEndsAt, alertsOn: s.restAlerts, now: now) {
      playRestHaptic()
    }
    if end != nil { restTick() }
    if retimed { scheduleRestTimer() }
  }
}
