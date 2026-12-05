import Foundation
import HealthKit
import os

/// The iPhone's own workout session (iOS 26+): live heart rate from AirPods Pro 3
/// or any HealthKit heart-rate sensor, and active energy measured from it. JS
/// decides everything (src/lib/calorieTracker.ts, src/lib/healthSync.ts); this
/// only starts, stops, saves and discards.
///
/// At most one Health workout comes out of it, and only through `save`, which JS
/// calls only where the #167 single-writer handshake has already decided that
/// the phone writes. Everywhere else the session is discarded.
///
/// Kept free of ExpoModulesCore, like `WorkoutEntries`, so it type-checks
/// against the iOS SDK alone.
@available(iOS 26.0, *)
final class PhoneWorkoutSession: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  private let store: HKHealthStore
  private let log = Logger(subsystem: "app.ischys.mobile", category: "PhoneSession")
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  private var stopped: (() -> Void)?
  /// Set by HealthModule; called off the main queue.
  var onMetrics: (([String: Any]) -> Void)?

  init(store: HKHealthStore) {
    self.store = store
  }

  private let energyType = HKQuantityType(.activeEnergyBurned)
  private let hrType = HKQuantityType(.heartRate)
  private let bpm = HKUnit.count().unitDivided(by: .minute())

  /// "running" when one is attached; "recovered" after a relaunch (the system
  /// kept the session alive); else a new one, "started" or "failed".
  func start(at start: Date) async -> String {
    if session != nil { return "running" }
    if let recovered = await recover() {
      attach(recovered)
      log.info("recovered")
      return "recovered"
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

  /// Ends the activity at `end`, adds the estimate top-up (flagged), ends
  /// collection, and returns the totals. Nil when no session is attached.
  func stop(at end: Date, topUpKcal: Double, estimated: Bool) async -> [String: Any]? {
    guard let session, let builder else { return nil }
    if topUpKcal > 0, let begun = builder.startDate, end > begun {
      let flag: [String: Any] = [WorkoutEntries.estimatedKey: 1]
      let sample = HKCumulativeQuantitySample(
        type: energyType, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: topUpKcal),
        start: begun, end: end, device: .local(), metadata: flag)
      try? await builder.addSamples([sample])
    }
    if estimated { try? await builder.addMetadata([WorkoutEntries.estimatedKey: 1]) }
    if session.state == .running || session.state == .paused || session.state == .prepared {
      await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
        DispatchQueue.main.async {
          var done = false
          let finish = {
            if !done {
              done = true
              c.resume()
            }
          }
          self.stopped = finish
          session.stopActivity(with: end)
          // Never hang the finish on a state change that does not come.
          DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: finish)
        }
      }
    }
    try? await builder.endCollection(at: end)
    return totals()
  }

  /// The HKWorkout's UUID, or nil. Nil also for the iOS 26.4+ case where
  /// finishWorkout returns neither a workout nor an error (JS then looks in
  /// Health before writing its own, so a save that did happen is not doubled).
  func save() async -> String? {
    guard let builder else { return nil }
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
    session = nil
    builder = nil
    stopped = nil
  }

  /// The builder's totals in the shape JS reads (`PhoneSessionTotals`). A key
  /// is left out when there is no value; JS reads a missing key as null.
  private func totals() -> [String: Any] {
    var out: [String: Any] = [
      "kcal": builder?.statistics(for: energyType)?.sumQuantity()?.doubleValue(for: .kilocalorie()) ?? 0
    ]
    let hr = builder?.statistics(for: hrType)
    if let avg = hr?.averageQuantity()?.doubleValue(for: bpm) { out["avgHr"] = avg }
    if let max = hr?.maximumQuantity()?.doubleValue(for: bpm) { out["maxHr"] = max }
    if let last = hr?.mostRecentQuantityDateInterval() {
      out["lastHrAtMs"] = last.end.timeIntervalSince1970 * 1000
    }
    return out
  }

  // MARK: HKWorkoutSessionDelegate

  func workoutSession(
    _ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
    from fromState: HKWorkoutSessionState, date: Date
  ) {
    if toState == .stopped { DispatchQueue.main.async { self.stopped?() } }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    log.error("session failed: \(error.localizedDescription, privacy: .public)")
    onMetrics?(["failed": true])
  }

  // MARK: HKLiveWorkoutBuilderDelegate

  func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

  func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
    guard collectedTypes.contains(energyType) || collectedTypes.contains(hrType) else { return }
    var p = totals()
    if let now = workoutBuilder.statistics(for: hrType)?.mostRecentQuantity()?.doubleValue(for: bpm) {
      p["bpm"] = now.rounded()
    }
    p["hrAtMs"] = p["lastHrAtMs"]
    onMetrics?(p)
  }
}
