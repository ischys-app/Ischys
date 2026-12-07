import Foundation
import HealthKit
import os

private let phoneEnergyType = HKQuantityType(.activeEnergyBurned)
private let phoneHrType = HKQuantityType(.heartRate)
private let phoneBpm = HKUnit.count().unitDivided(by: .minute())

/// The iPhone's own workout session (iOS 26+): live heart rate from AirPods Pro 3
/// or any HealthKit heart-rate sensor, and active energy measured from it. JS
/// decides everything (src/lib/calorieTracker.ts, src/lib/healthSync.ts); this
/// only starts, stops, saves and discards.
///
/// At most one Health workout comes out of it, and only through `save`, which JS
/// calls only where the #167 single-writer handshake has already decided that
/// the phone writes. Everywhere else the session is discarded. The estimate's
/// top-up energy is added in `save`, never in `stop`, so a discarded session
/// leaves no estimate behind.
///
/// Confined to the main actor: the bridge's Tasks and HealthKit's delegate
/// callbacks would otherwise touch `session`/`builder` from several threads.
/// JS also runs the calls one at a time (modules/health/index.ts), so one
/// workout's discard cannot interleave with the next one's start.
///
/// Kept free of ExpoModulesCore, like `WorkoutEntries`, so it type-checks
/// against the iOS SDK alone.
@available(iOS 26.0, *)
@MainActor
final class PhoneWorkoutSession: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  private let store: HKHealthStore
  private let log = Logger(subsystem: "app.ischys.mobile", category: "PhoneSession")
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  private var stopWaiter: CheckedContinuation<Void, Never>?
  private var stopToken = 0
  /// Set once by HealthModule before any session starts; called from
  /// HealthKit's queue.
  nonisolated(unsafe) var onMetrics: (([String: Any]) -> Void)?

  nonisolated init(store: HKHealthStore) {
    self.store = store
    super.init()
  }

  /// A session or orphan older than this before the workout's start belongs to
  /// another workout.
  private static let startSlack: TimeInterval = 60

  /// "running" when this workout's session is attached; "recovered" when the
  /// system kept it alive across a relaunch; else a new one, "started" or
  /// "failed". A session left from another workout, or one already stopped,
  /// is discarded rather than reused.
  func start(at start: Date) async -> String {
    if let s = session, let b = builder {
      if isCurrent(s, b, start) { return "running" }
      log.info("dropping a stale session")
      b.discardWorkout()
      s.end()
      clear()
    }
    if let recovered = await recover() {
      let b = recovered.associatedWorkoutBuilder()
      if isCurrent(recovered, b, start) {
        attach(recovered)
        log.info("recovered")
        return "recovered"
      }
      log.info("dropping an orphan session")
      b.discardWorkout()
      recovered.end()
    }
    let config = HKWorkoutConfiguration()
    config.activityType = .traditionalStrengthTraining
    config.locationType = .indoor
    do {
      let s = try HKWorkoutSession(healthStore: store, configuration: config)
      s.associatedWorkoutBuilder().dataSource =
        HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
      attach(s)
      guard let builder else { throw CocoaError(.featureUnsupported) }
      s.prepare()
      s.startActivity(with: start)
      // The workout began before the session (the Watch got 30 s first, or the
      // screen reopened): stamp it from the workout's start so Health's entry
      // spans the same window `findWorkout`/`replaceWorkout` use. Now, if refused.
      do {
        try await builder.beginCollection(at: start)
      } catch {
        log.error("beginCollection at the workout's start refused; starting now")
        try await builder.beginCollection(at: Date())
      }
      log.info("started")
      return "started"
    } catch {
      log.error("start failed: \(error.localizedDescription, privacy: .public)")
      builder?.discardWorkout()
      session?.end()
      clear()
      return "failed"
    }
  }

  /// Ends the activity and collection at `end` and returns the totals. Writes
  /// nothing more: whether this becomes a Health workout is decided later.
  /// Nil when no session is attached.
  func stop(at end: Date) async -> [String: Any]? {
    guard let session, let builder else { return nil }
    if session.state == .running || session.state == .paused || session.state == .prepared {
      stopToken += 1
      let token = stopToken
      await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
        stopWaiter = c
        session.stopActivity(with: end)
        // Never hang the finish on a state change that does not come.
        Task { @MainActor [weak self] in
          try? await Task.sleep(nanoseconds: 5_000_000_000)
          if self?.stopToken == token { self?.resumeStop() }
        }
      }
    }
    try? await builder.endCollection(at: end)
    return Self.totals(of: builder)
  }

  /// Adds the estimate's top-up energy (flagged `ischys_estimated`) and the
  /// flag on the workout when `estimated`, then saves. The HKWorkout's UUID,
  /// or nil. Nil also for the iOS 26.4+ case where finishWorkout returns
  /// neither a workout nor an error (JS then asks Health before writing its
  /// own, so a save that did happen is not doubled).
  func save(topUpKcal: Double, estimated: Bool) async -> String? {
    guard let builder else { return nil }
    if topUpKcal > 0, let begun = builder.startDate {
      let end = builder.endDate ?? Date()
      if end > begun {
        let sample = HKCumulativeQuantitySample(
          type: phoneEnergyType, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: topUpKcal),
          start: begun, end: end, device: .local(), metadata: [WorkoutEntries.estimatedKey: 1])
        do {
          try await builder.addSamples([sample])
        } catch {
          log.error("top-up not added: \(error.localizedDescription, privacy: .public)")
        }
      }
    }
    if estimated { try? await builder.addMetadata([WorkoutEntries.estimatedKey: 1]) }
    var workout: HKWorkout?
    do {
      workout = try await builder.finishWorkout()
    } catch {
      log.error("finishWorkout failed: \(error.localizedDescription, privacy: .public)")
    }
    session?.end()
    clear()
    if workout == nil { log.error("finishWorkout gave no workout") }
    return workout?.uuid.uuidString
  }

  /// Throws the session's recording away; also ends a recoverable orphan
  /// session left by a previous launch.
  func discard() async {
    if session == nil, let orphan = await recover() { attach(orphan) }
    builder?.discardWorkout()
    session?.end()
    clear()
  }

  // MARK: Helpers

  private func isCurrent(_ s: HKWorkoutSession, _ b: HKLiveWorkoutBuilder, _ start: Date) -> Bool {
    guard s.state == .running || s.state == .paused else { return false }
    guard let begun = b.startDate else { return false }
    return begun >= start.addingTimeInterval(-Self.startSlack)
  }

  private func recover() async -> HKWorkoutSession? {
    await withCheckedContinuation { (c: CheckedContinuation<HKWorkoutSession?, Never>) in
      store.recoverActiveWorkoutSession { s, _ in c.resume(returning: s) }
    }
  }

  private func attach(_ s: HKWorkoutSession) {
    session = s
    builder = s.associatedWorkoutBuilder()
    s.delegate = self
    builder?.delegate = self
  }

  private func clear() {
    resumeStop()
    session = nil
    builder = nil
  }

  private func resumeStop() {
    stopWaiter?.resume()
    stopWaiter = nil
  }

  /// The builder's totals in the shape JS reads (`PhoneSessionTotals`). A key
  /// is left out when there is no value; JS reads a missing key as null.
  nonisolated private static func totals(of builder: HKWorkoutBuilder) -> [String: Any] {
    var out: [String: Any] = [
      "kcal": builder.statistics(for: phoneEnergyType)?.sumQuantity()?.doubleValue(for: .kilocalorie()) ?? 0
    ]
    let hr = builder.statistics(for: phoneHrType)
    if let avg = hr?.averageQuantity()?.doubleValue(for: phoneBpm) { out["avgHr"] = avg }
    if let max = hr?.maximumQuantity()?.doubleValue(for: phoneBpm) { out["maxHr"] = max }
    if let last = hr?.mostRecentQuantityDateInterval() {
      out["lastHrAtMs"] = last.end.timeIntervalSince1970 * 1000
    }
    return out
  }

  // MARK: HKWorkoutSessionDelegate (called on HealthKit's queue)

  nonisolated func workoutSession(
    _ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
    from fromState: HKWorkoutSessionState, date: Date
  ) {
    if toState == .stopped { Task { @MainActor in self.resumeStop() } }
  }

  nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    Logger(subsystem: "app.ischys.mobile", category: "PhoneSession")
      .error("session failed: \(error.localizedDescription, privacy: .public)")
    onMetrics?(["failed": true])
  }

  // MARK: HKLiveWorkoutBuilderDelegate (called on HealthKit's queue)

  nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

  nonisolated func workoutBuilder(
    _ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>
  ) {
    guard collectedTypes.contains(phoneEnergyType) || collectedTypes.contains(phoneHrType) else { return }
    // From the builder HealthKit hands over, never `self.builder`, which is the
    // main actor's.
    var p = Self.totals(of: workoutBuilder)
    if let now = workoutBuilder.statistics(for: phoneHrType)?.mostRecentQuantity()?.doubleValue(for: phoneBpm) {
      p["bpm"] = now.rounded()
    }
    p["hrAtMs"] = p["lastHrAtMs"]
    onMetrics?(p)
  }
}
