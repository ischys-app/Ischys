import Foundation
import WatchConnectivity

/// The workout state the phone pushes to the Watch. The phone serialises the
/// exact same shape (see frontend/src/lib/watchBridge.ts).
///
/// Decoded leniently: any missing field falls back, so a partial push never
/// throws and blanks the screen.
struct PhoneState {
  var screen: WatchScreen = .start
  /// nil when the push didn't carry routines at all, which is different from
  /// carrying none. A session push has no `routines` key, and treating that as
  /// "the user has no routines" wiped the Start screen's list.
  var routines: [RoutineItem]?
  /// When the *workout* began, not when this Watch's session did. nil when the
  /// phone hasn't said (it pushes 0), so the Watch keeps its own origin.
  var startedAt: Date?
  var routineName = ""
  var exerciseName = ""
  var equipment = ""
  /// "SUPERSET A · 1 OF 2", or empty when the exercise stands alone.
  var supersetLabel = ""
  var setNum = 1
  var setCount = 1
  var weight = ""
  var reps = ""
  var prevWeight = ""
  var prevReps = ""
  var setDots: [SetDot] = []
  var resting = false
  var restRemaining = 0
  var restTotal = 0
  /// When the running rest ends. nil when not resting, or when the phone did
  /// not say (it pushes 0) — the Watch then has nothing to count down to.
  var restEndsAt: Date?
  /// The phone's `rest_timer_alerts` setting. Absent reads as off.
  var restAlerts = false
  var nextSetLabel = ""
  /// "kg" or "lb": the unit `weight`, `prevWeight` and `volume` are already
  /// expressed in. The phone converts; the Watch only labels, steps the Crown
  /// by it, and says which it was showing when it logs a set. nil when the push
  /// didn't carry one (a Start-screen push), so the last known unit stands.
  var unit: String?
  /// Session volume, already in `unit`.
  var volume = 0
  var setsDone = 0
  var setsTotal = 0
  var summary: SessionSummary?
  /// First name of the profile active on the phone, on the off screen. May be blank.
  var profileName = ""

  init(from d: [String: Any]) {
    screen = WatchScreen(wire: d["screen"] as? String)
    profileName = d["profileName"] as? String ?? ""
    supersetLabel = d["supersetLabel"] as? String ?? ""
    // Cached in Theme so the Watch opens in the right accent even before the
    // phone has pushed anything this launch.
    if let t = d["themeId"] as? String { Ischys.themeId = t }
    if let rs = d["routines"] as? [[String: Any]] {
      routines = rs.map {
        RoutineItem(
          id: $0["id"] as? String ?? "",
          name: $0["name"] as? String ?? "",
          initials: $0["initials"] as? String ?? "",
          exerciseCount: $0["exerciseCount"] as? Int ?? 0
        )
      }
    }
    // Epoch milliseconds. A Double covers it exactly; `as? Int` would fail on a
    // JS number that arrives bridged as NSNumber(double).
    if let ms = (d["startedAt"] as? NSNumber)?.doubleValue, ms > 0 {
      startedAt = Date(timeIntervalSince1970: ms / 1000)
    }
    routineName = d["routineName"] as? String ?? ""
    exerciseName = d["exerciseName"] as? String ?? ""
    equipment = d["equipment"] as? String ?? ""
    setNum = d["setNum"] as? Int ?? 1
    setCount = d["setCount"] as? Int ?? 1
    weight = d["weight"] as? String ?? ""
    reps = d["reps"] as? String ?? ""
    prevWeight = d["prevWeight"] as? String ?? ""
    prevReps = d["prevReps"] as? String ?? ""
    setDots = (d["setDots"] as? [String] ?? []).map {
      switch $0 {
      case "done": return .done
      case "active": return .active
      default: return .pending
      }
    }
    resting = d["resting"] as? Bool ?? false
    restRemaining = d["restRemaining"] as? Int ?? 0
    restTotal = d["restTotal"] as? Int ?? 0
    // Epoch milliseconds, read as a Double for the same reason as `startedAt`.
    if let ms = (d["restEndsAt"] as? NSNumber)?.doubleValue, ms > 0 {
      restEndsAt = Date(timeIntervalSince1970: ms / 1000)
    }
    restAlerts = d["restAlerts"] as? Bool ?? false
    nextSetLabel = d["nextSetLabel"] as? String ?? ""
    // Anything but the two known units is ignored rather than shown.
    if let u = d["unit"] as? String, u == "kg" || u == "lb" { unit = u }
    volume = d["volume"] as? Int ?? 0
    setsDone = d["setsDone"] as? Int ?? 0
    setsTotal = d["setsTotal"] as? Int ?? 0
    if let s = d["summary"] as? [String: Any] {
      summary = SessionSummary(
        routineName: s["routineName"] as? String ?? "",
        dateLabel: s["dateLabel"] as? String ?? "",
        timeLabel: s["timeLabel"] as? String ?? "",
        volume: s["volume"] as? Int ?? 0,
        unit: unit ?? "kg",
        sets: s["sets"] as? Int ?? 0,
        avgHr: s["avgHr"] as? Int ?? 0,
        activeCal: s["activeCal"] as? Int ?? 0,
        prs: s["prs"] as? Int ?? 0
      )
    }
  }
}

/// The Watch's single WCSession owner. Receives state from the phone; sends the
/// user's actions and live metrics back. Metrics never travel any other way —
/// HR/energy are pushed here so the phone's header chip is real-time rather than
/// waiting on HealthKit sync.
final class PhoneLink: NSObject, WCSessionDelegate {
  static let shared = PhoneLink()

  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  // MARK: Watch → phone

  private func send(_ payload: [String: Any]) {
    let s = WCSession.default
    guard s.activationState == .activated else { return }
    if s.isReachable {
      s.sendMessage(payload, replyHandler: nil, errorHandler: nil)
    } else {
      // Queued, delivered when the phone next runs. Fine for discrete actions.
      s.transferUserInfo(payload)
    }
  }

  /// `send`, for a message the phone must not miss: if the live send fails it
  /// is queued as well. The phone may then hear it twice, and takes the second
  /// as the same message (#167).
  private func sendReliably(_ payload: [String: Any]) {
    let s = WCSession.default
    guard s.activationState == .activated else { return }
    if s.isReachable {
      s.sendMessage(
        payload, replyHandler: nil,
        errorHandler: { _ in
          // The session may have been deactivated meanwhile; queuing on one
          // that is not activated does nothing.
          guard WCSession.default.activationState == .activated else { return }
          WCSession.default.transferUserInfo(payload)
        })
    } else {
      s.transferUserInfo(payload)
    }
  }

  /// `unit` is the unit `weight` is in — the one the Watch was showing. Sent
  /// with the set so the phone converts the right way even if the preference
  /// changed while this message was in flight.
  func logSet(weight: String, reps: String, unit: String) {
    send(["action": "logSet", "weight": weight, "reps": reps, "unit": unit])
  }
  func adjustRest(_ seconds: Int) { send(["action": "adjustRest", "seconds": seconds]) }
  func skipRest() { send(["action": "skipRest"]) }
  /// Finish, from a Watch that has already ended and saved its session. Sent
  /// now when the phone is in reach, queued otherwise.
  func endWorkout() { send(["action": "end"]) }

  /// Whether a finish request sent now would reach the phone now, so that an
  /// answer can be waited for.
  var canAskNow: Bool {
    let s = WCSession.default
    return s.activationState == .activated && s.isReachable
  }

  /// Finish, from a Watch that keeps recording until the phone answers (#95).
  /// The phone replies with `finishVerdict` and this `finishId` (see `receive`).
  ///
  /// Never queued: a queued request is answered whenever the phone next runs,
  /// far too late to wait for. If it cannot be sent, or sending fails, the
  /// model is told, ends the session and queues a plain `endWorkout` instead.
  func requestFinish(id: String) {
    guard canAskNow else {
      Task { @MainActor in WorkoutModel.shared.finishUndeliverable(id: id) }
      return
    }
    WCSession.default.sendMessage(
      ["action": "end", "finishId": id], replyHandler: nil,
      errorHandler: { _ in
        Task { @MainActor in WorkoutModel.shared.finishUndeliverable(id: id) }
      })
  }

  /// Finish, queued for whenever the phone next runs: for a request that could
  /// not be delivered live. Always `transferUserInfo`, never `sendMessage`,
  /// which has just failed.
  func queueEndWorkout() {
    let s = WCSession.default
    guard s.activationState == .activated else { return }
    s.transferUserInfo(["action": "end"])
  }
  func discardWorkout() { send(["action": "discard"]) }
  func addSet() { send(["action": "addSet"]) }
  func startEmpty() { send(["action": "startEmpty"]) }
  func startRoutine(_ id: String) { send(["action": "startRoutine", "routineId": id]) }
  /// Ask the phone to (re)push the current workout state — closes the race where
  /// our session screen appears before the phone's first state push lands, which
  /// left the Watch showing empty defaults (0 reps, set 1 of 1).
  func requestState() { send(["action": "requestState"]) }
  /// Confirms the Watch saved this session as an HKWorkout, so the phone won't
  /// write a duplicate. The phone reads the absence of this (a timeout) as "the
  /// Watch didn't save" and writes the workout itself — no finished workout lost.
  /// `uuid` is the saved HKWorkout's, which the phone stores against the workout.
  /// `start`/`end` are when the recording ran (epoch ms over the wire): a phone
  /// that wrote its own entry before this arrived matches it to that workout by
  /// them, and takes its own entry back (#167).
  ///
  /// Sent live and, if that fails, queued: lost, the phone writes a second entry.
  func workoutSaved(uuid: String, start: Date, end: Date) {
    sendReliably([
      "action": "workoutSaved", "uuid": uuid,
      "startedAt": start.timeIntervalSince1970 * 1000,
      "endedAt": end.timeIntervalSince1970 * 1000,
    ])
  }
  /// The recording was meant to be saved and was not (too short, the end never
  /// confirmed, or the save failed). A phone that finished the workout and was
  /// told we would save it then writes it itself at once (#167).
  /// Sent live and, if that fails, queued, with when it was sent: a queued copy
  /// can reach the phone long after, and must not count for a later finish.
  func workoutSaveFailed() {
    sendReliably(["action": "workoutSaveFailed", "sentAt": Date().timeIntervalSince1970 * 1000])
  }

  /// Live sensor metrics, pushed frequently. Sent live when the phone app is
  /// reachable; otherwise coalesced into the application context so the newest HR
  /// lands the moment the phone app is frontmost again — without this the phone's
  /// pulse froze whenever the wrist dropped and the Watch app backgrounded.
  func sendMetrics(hr: Int, activeCal: Int) {
    let s = WCSession.default
    guard s.activationState == .activated else { return }
    let payload: [String: Any] = ["metrics": true, "hr": hr, "cal": activeCal]
    if s.isReachable {
      s.sendMessage(payload, replyHandler: nil, errorHandler: nil)
    } else {
      try? s.updateApplicationContext(payload)
    }
  }

  // MARK: Phone → watch

  private func receive(_ context: [String: Any]) {
    // The phone's answer to a finish request (#95). It travels as a state push
    // because that is the one channel an older Watch build already reads
    // harmlessly; the phone only sends it to a Watch that asked with an id.
    if let raw = context["finishVerdict"] as? String, let id = context["finishId"] as? String {
      if let verdict = FinishHandshake.Verdict(rawValue: raw) {
        Task { @MainActor in WorkoutModel.shared.finishVerdict(verdict, id: id) }
      }
      // On its own (the phone had no workout screen to describe) it is not a
      // state at all, and decoding it as one would blank the session screen.
      if context["screen"] == nil { return }
    }
    let state = PhoneState(from: context)
    Task { @MainActor in WorkoutModel.shared.apply(state) }
  }

  func session(
    _ session: WCSession,
    activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    updateReachability(session)
  }

  // Reachability drives the S-B start state. `isReachable` flips as the phone app
  // comes and goes; mirror it onto the model so StartView can dim its routines and
  // warn, without any view touching WCSession directly.
  func sessionReachabilityDidChange(_ session: WCSession) {
    updateReachability(session)
  }

  private func updateReachability(_ session: WCSession) {
    let reachable = session.isReachable
    Task { @MainActor in WorkoutModel.shared.phoneReachable = reachable }
  }

  // Latest full state — the phone coalesces rapid updates into this.
  func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    receive(context)
  }

  // A one-off push (e.g. immediately after launch, before context settles), or a
  // command from the phone ending the session on the user's behalf.
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    if handleCommand(message) { return }
    receive(message)
  }

  // The phone finishing the workout and asking who writes it to Health (#167).
  // The answer is whether we are saving our recording: if we are, the phone
  // leaves the entry to us; if not, it writes its own. Answered at once, as
  // soon as the end has been asked of the session, not once the save is done,
  // so the phone has its answer while the link that carried the stop is up.
  func session(
    _ session: WCSession,
    didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    guard message["cmd"] is String else {
      replyHandler([:])
      receive(message)
      return
    }
    DispatchQueue.main.async {
      let saving = Self.apply(command: message)
      replyHandler(["saving": saving])
    }
  }

  // A queued delivery from the phone — an end/discard command sent while the Watch
  // was unreachable. transferUserInfo lands here FIFO once the app runs, so a phone
  // that ended the workout still ends our session even if it wasn't reachable then.
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
    if handleCommand(userInfo) { return }
    receive(userInfo)
  }

  // The phone ends the Watch session when the user finishes/discards there. Save
  // on a plain stop; throw away on a discard so nothing reaches Health.
  //
  // A stop is also how the phone's workout screen says a finish the Watch asked
  // for has worked (#95): either way the workout is over on the phone, so
  // whatever the Watch was waiting to hear is settled.
  private func handleCommand(_ message: [String: Any]) -> Bool {
    guard message["cmd"] is String else { return false }
    DispatchQueue.main.async { _ = Self.apply(command: message) }
    return true
  }

  /// Carries out an end command from the phone. Returns whether a recording
  /// is being saved as a result. Main queue only.
  ///
  /// A command the phone queued because we were out of reach carries the
  /// time it was sent, and can arrive after the next workout has begun here:
  /// that session is not the one it was about, and is left alone.
  @MainActor
  private static func apply(command message: [String: Any]) -> Bool {
    let cmd = message["cmd"] as? String
    let sentAt = (message["sentAt"] as? NSNumber).map {
      Date(timeIntervalSince1970: $0.doubleValue / 1000)
    }
    guard
      SessionEnd.commandApplies(
        sentAt: sentAt, sessionStart: WorkoutManager.shared.currentSessionStart)
    else { return false }
    WorkoutModel.shared.finishSettled()
    // Also leaves the workout's pages when there is no session to end.
    let ending = WorkoutModel.shared.endSessionOrLeave(discard: cmd == "discard")
    // A session closed a moment ago, on the wrist, may still be being saved:
    // that is a save too, and its report follows (#167).
    return ending || WorkoutManager.shared.savingClosedSession(forStopSentAt: sentAt)
  }
}
