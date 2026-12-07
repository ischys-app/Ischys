import Foundation
import HealthKit

/// Ischys's own strength workouts in Apple Health: writing one, finding the one
/// over a window, and replacing one the phone wrote when its time is edited.
///
/// Kept apart from `HealthModule` and free of ExpoModulesCore, so it depends on
/// HealthKit alone and can be type-checked against the iOS SDK by itself.
final class WorkoutEntries {
  /// Who put an entry in Health. The Watch companion's bundle id is the phone
  /// app's plus a suffix, which is how the two are told apart.
  enum Writer: String {
    case phone
    case watch
  }

  struct Entry {
    let workout: HKWorkout
    let writer: Writer
    let energyKcal: Double

    /// The shape JS reads (epoch milliseconds, as everywhere in the module).
    var payload: [String: Any] {
      [
        "uuid": workout.uuid.uuidString,
        "startedAt": workout.startDate.timeIntervalSince1970 * 1000,
        "endedAt": workout.endDate.timeIntervalSince1970 * 1000,
        "energyKcal": energyKcal,
        "writer": writer.rawValue,
        "bundleId": workout.sourceRevision.source.bundleIdentifier,
      ]
    }
  }

  enum ReplaceOutcome {
    case replaced(UUID)
    /// No entry with that UUID any more: it was deleted in Health. Only ever
    /// the answer of a query that ran and found nothing; a query that could not
    /// run is `.failed`.
    case missing
    /// The entry is not one the phone wrote. Nothing was done to it.
    case notOurs
    /// iOS does not let Ischys write workouts.
    case denied
    /// Nothing changed, and nothing was learned either: a query or a write did
    /// not go through (a locked phone refuses both). The entry is still the
    /// workout's, and the next edit to its time tries again.
    case failed

    var payload: [String: Any] {
      switch self {
      case .replaced(let uuid): return ["status": "replaced", "uuid": uuid.uuidString]
      case .missing: return ["status": "missing"]
      case .notOurs: return ["status": "notOurs"]
      case .denied: return ["status": "denied"]
      case .failed: return ["status": "failed"]
      }
    }
  }

  /// On every entry `replace` saves: the UUID of the entry it stands in for.
  /// What lets a replace that was cut short be recognised and finished later.
  static let replacesKey = "IschysReplacesWorkoutUUID"

  /// On an energy sample and its workout: the energy is the bodyweight
  /// estimate (src/domain/calorieEstimate.ts), not a measurement. Value 1.
  static let estimatedKey = "ischys_estimated"

  private let store: HKHealthStore

  init(store: HKHealthStore) {
    self.store = store
  }

  private var energyType: HKQuantityType? {
    HKObjectType.quantityType(forIdentifier: .activeEnergyBurned)
  }

  /// Write access to workouts. Unlike read access, HealthKit reports this one
  /// honestly, so "denied" here really is denied.
  var canWriteWorkouts: Bool {
    store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized
  }

  /// Which half of Ischys wrote a sample, or nil when it was another app.
  ///
  /// Only workouts written by Ischys ever count. Another app's strength session
  /// overlapping a window must not be mistaken for the user's workout, so the
  /// source must be our own bundle id, or the Watch companion's (ours plus a
  /// suffix).
  ///
  /// The bundle id alone does not tell the halves apart: on a real phone, Health
  /// gives the Watch app's recordings the PHONE app's bundle id (#167). What
  /// does is the hardware the sample was written on, so that decides.
  func writer(of sample: HKSample) -> Writer? {
    Self.writer(
      bundleId: sample.sourceRevision.source.bundleIdentifier,
      ours: Bundle.main.bundleIdentifier ?? "",
      productType: sample.sourceRevision.productType,
      deviceModel: sample.device?.model
    )
  }

  /// `writer(of:)` on plain values, so it can be tested without HealthKit.
  static func writer(
    bundleId id: String, ours: String, productType: String?, deviceModel: String?
  ) -> Writer? {
    guard !ours.isEmpty, id == ours || id.hasPrefix(ours + ".") else { return nil }
    let onWatch =
      (productType?.hasPrefix("Watch") ?? false) || deviceModel == "Watch"
    if onWatch { return .watch }
    // No hardware recorded: fall back to the bundle id.
    let onPhone =
      (productType?.hasPrefix("iPhone") ?? false) || deviceModel == "iPhone"
    if onPhone { return .phone }
    return id == ours ? .phone : .watch
  }

  // MARK: Writing

  /// Saves one strength-training workout spanning [start, end], with the active
  /// energy for that window when there is any. Returns nil when HealthKit
  /// finished without producing a workout.
  ///
  /// `estimated` marks the energy as the bodyweight estimate: `estimatedKey`
  /// goes on the energy sample and on the workout.
  ///
  /// `replacing` is set only by `replace`: the entry this one stands in for,
  /// recorded in its metadata. A finished workout's entry carries none.
  func save(
    start: Date, end: Date, energyKcal: Double, estimated: Bool = false, replacing: UUID? = nil
  ) async throws -> HKWorkout? {
    let config = HKWorkoutConfiguration()
    // Traditional = weights/machines (what Ischys logs). Functional would be
    // kettlebell/bodyweight movement work; wrong for a barbell app.
    config.activityType = .traditionalStrengthTraining

    let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
    try await builder.beginCollection(at: start)

    // Attach the workout's energy, so Fitness shows calories rather than a
    // blank: what the Watch measured, or the bodyweight estimate, flagged as
    // such (`estimatedKey`) so it is never passed off as a measurement. A zero
    // adds no sample. A sample that cannot be added is not a reason to lose
    // the workout.
    if energyKcal > 0, let energyType {
      let quantity = HKQuantity(unit: .kilocalorie(), doubleValue: energyKcal)
      let sample = HKCumulativeQuantitySample(
        type: energyType, quantity: quantity, start: start, end: end,
        metadata: estimated ? [Self.estimatedKey: 1] : nil
      )
      try? await builder.addSamples([sample])
    }
    if estimated {
      try? await builder.addMetadata([Self.estimatedKey: 1])
    }

    // Only bookkeeping for a later replace, so, like the energy, failing to
    // attach it is not a reason to lose the entry.
    if let replacing {
      try? await builder.addMetadata([Self.replacesKey: replacing.uuidString])
    }

    try await builder.endCollection(at: end)
    return try await builder.finishWorkout()
  }

  // MARK: Finding

  /// The strength HKWorkout Ischys has put over [start, end], if there is one.
  ///
  /// Overlap, not containment: the Watch's session begins a moment after the
  /// workout does and its HKWorkout is stamped from the session, so a strict
  /// match would miss exactly the entry being looked for.
  ///
  /// A query error (including workout-read access being denied, which HealthKit
  /// reports as no data rather than an error) finds nothing.
  ///
  /// When both halves wrote one — the rare duplicate — the Watch's is the one
  /// returned: it is the recording, and the one that must never be altered.
  func find(start: Date, end: Date) async -> Entry? {
    // An error is "nothing found" here, and deliberately: the finish path asks
    // this before writing, and must write rather than lose a workout.
    best(of: await matches(start: start, end: end) ?? [])
  }

  enum Lookup {
    case found(Entry)
    case none
    /// HealthKit could not answer (a locked phone refuses every query).
    case failed

    var payload: [String: Any] {
      switch self {
      case .found(let entry): return entry.payload.merging(["status": "found"]) { a, _ in a }
      case .none: return ["status": "none"]
      case .failed: return ["status": "failed"]
      }
    }
  }

  /// `find`, telling "none" from "could not ask". For the one caller for whom
  /// reading an error as none could write a second entry: a phone workout
  /// session whose save gave no workout (src/lib/phoneSessionFinish.ts).
  func lookup(start: Date, end: Date) async -> Lookup {
    guard let found = await matches(start: start, end: end) else { return .failed }
    return best(of: found).map { .found($0) } ?? .none
  }

  private func best(of found: [Match]) -> Entry? {
    var best: Match?
    for match in found {
      if let current = best {
        let better =
          current.writer == match.writer
          ? match.overlap > current.overlap : match.writer == .watch
        if !better { continue }
      }
      best = match
    }

    guard let best else { return nil }
    return Entry(workout: best.workout, writer: best.writer, energyKcal: energyKcal(of: best.workout))
  }

  /// Ischys's strength workouts covering most of [start, end], each with who
  /// wrote it and how much of the window it covers. Nil when HealthKit could
  /// not answer, which is not the same as there being none.
  private typealias Match = (workout: HKWorkout, writer: Writer, overlap: TimeInterval)

  private func matches(start: Date, end: Date) async -> [Match]? {
    let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
      HKQuery.predicateForSamples(withStart: start, end: end, options: []),
      HKQuery.predicateForWorkouts(with: .traditionalStrengthTraining),
    ])
    let sessionLength = end.timeIntervalSince(start)
    guard let found = await workouts(matching: predicate) else { return nil }

    return found.compactMap { workout -> Match? in
      guard let writer = writer(of: workout) else { return nil }
      // Back-to-back sessions touch at an endpoint and would otherwise match on
      // overlap alone. A real match covers most of both intervals, so require
      // that of it.
      let overlap = min(end, workout.endDate).timeIntervalSince(max(start, workout.startDate))
      guard overlap > 0 else { return nil }
      let length = workout.endDate.timeIntervalSince(workout.startDate)
      guard overlap >= length / 2, overlap >= sessionLength / 2 else { return nil }
      return (workout, writer, overlap)
    }
  }

  // MARK: Removing a duplicate

  enum DuplicateOutcome {
    /// The Watch's recording of the same session is in Health, so the phone's
    /// copy was deleted. Carries the recording's UUID.
    case removed(UUID)
    /// No Watch recording covers it (yet): the phone's entry stays. Carries a
    /// UUID only when the entry is a different one from the one asked about:
    /// the stand-in a cut-short replace saved.
    case kept(UUID?)
    /// Health answered, and has no such entry any more.
    case missing
    /// The entry is not one the phone wrote. Nothing was done to it.
    case notOurs
    /// Nothing changed and nothing was learned: a query or the delete did not
    /// go through (a locked phone refuses both).
    case failed

    var payload: [String: Any] {
      switch self {
      case .removed(let uuid): return ["status": "removed", "uuid": uuid.uuidString]
      case .kept(let uuid):
        if let uuid { return ["status": "kept", "uuid": uuid.uuidString] }
        return ["status": "kept"]
      case .missing: return ["status": "missing"]
      case .notOurs: return ["status": "notOurs"]
      case .failed: return ["status": "failed"]
      }
    }
  }

  /// Every strength workout the PHONE wrote that starts at or after `since`, by
  /// UUID. Nil when HealthKit could not answer (a locked phone, above all).
  ///
  /// Where the duplicate sweep starts (#167): Health itself, not what the app
  /// recorded, so entries written before the app recorded them are found too.
  func phoneEntries(since: Date) async -> [UUID]? {
    let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
      HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate),
      HKQuery.predicateForWorkouts(with: .traditionalStrengthTraining),
    ])
    guard let found = await workouts(matching: predicate) else { return nil }
    return found.filter { writer(of: $0) == .phone }.map(\.uuid)
  }

  /// Deletes the entry the PHONE wrote, `uuid`, when the Watch's recording of
  /// the same session is also in Health (#167).
  ///
  /// The phone writes its own entry when the Watch has not confirmed its save
  /// within a few seconds and Health on the phone does not have the recording
  /// yet. The recording often reaches the phone minutes later, and then the
  /// session shows twice. The recording is the measurement and is never
  /// touched; the phone's entry was only ever a stand-in for it.
  ///
  /// Matched over the phone entry's own window, by the same rules as `find`.
  func removeIfWatchRecorded(uuid: UUID, excluding held: Set<UUID> = []) async -> DuplicateOutcome {
    guard let stored = await workouts(matching: HKQuery.predicateForObject(with: uuid)) else {
      return .failed
    }
    var phoneEntry = stored.first
    var adopted = false
    if phoneEntry == nil {
      // Gone may mean a replace that was cut short after deleting it: then the
      // entry it saved in its place is the workout's, as `replace` treats it.
      guard let leftovers = await replacements(of: uuid) else { return .failed }
      guard let leftover = leftovers.first else { return .missing }
      phoneEntry = leftover
      adopted = true
    }
    guard let phoneEntry else { return .missing }
    guard writer(of: phoneEntry) == .phone else { return .notOurs }

    guard let found = await matches(start: phoneEntry.startDate, end: phoneEntry.endDate) else {
      return .failed
    }
    // A recording another workout already holds is that workout's, however
    // much this window overlaps it (an edited time, say): never a reason to
    // delete this one.
    let recording = found
      .filter { $0.writer == .watch && !held.contains($0.workout.uuid) }
      .max { $0.overlap < $1.overlap }
    guard let recording else { return .kept(adopted ? phoneEntry.uuid : nil) }

    return await discard(phoneEntry) ? .removed(recording.workout.uuid) : .failed
  }

  enum OwnRemovalOutcome: String {
    /// The phone's entry was deleted.
    case removed
    /// Health answered, and has no such entry any more.
    case missing
    /// The entry is not one the phone wrote. Nothing was done to it.
    case notOurs
    /// Nothing changed: the query or the delete did not go through (a locked
    /// phone refuses both).
    case failed

    var payload: [String: Any] { ["status": rawValue] }
  }

  /// Deletes the entry the PHONE wrote, `uuid`, because the Watch has told the
  /// phone it saved its own recording of the same workout (#167; see
  /// src/lib/lateWatchSave.ts, which decides that it is the same workout).
  ///
  /// Unlike `removeIfWatchRecorded` this does not look for the recording in
  /// Health, so it needs no read access: an app always sees, and may delete,
  /// what it wrote itself. Anything written on the Watch is never touched.
  func removeOwn(uuid: UUID) async -> OwnRemovalOutcome {
    guard let stored = await workouts(matching: HKQuery.predicateForObject(with: uuid)) else {
      return .failed
    }
    guard let entry = stored.first else { return .missing }
    guard writer(of: entry) == .phone else { return .notOurs }
    return await discard(entry) ? .removed : .failed
  }

  // MARK: Replacing

  /// Gives an entry the PHONE wrote a new start and end: HealthKit samples
  /// cannot be edited, so a new workout is saved over the new window, carrying
  /// the old one's energy, and the old one is deleted.
  ///
  /// An entry from any other source — the Watch app's recording above all — is
  /// left exactly as it is and reported as `.notOurs`.
  ///
  /// The new entry is saved before the old one is deleted, so a failure part way
  /// leaves Health with the entry it had rather than with none.
  ///
  /// `.missing` is only ever a query that ran and found nothing. One that could
  /// not run — HealthKit refuses every query while the phone is locked, and
  /// this runs just after Save — is `.failed`, which keeps the entry on record.
  ///
  /// If the app is killed between "save new" and "delete old", Health holds
  /// both and the workout still points at the old one; killed just after the
  /// delete, it points at an entry that is gone. Every entry saved here names
  /// the one it replaces (`replacesKey`), so the next replace sees either case
  /// and finishes the job first: with the old entry still there, the leftover
  /// new one is taken back; with the old one gone, the leftover is the entry.
  /// Until that next replace the first case shows the workout twice in Health.
  func replace(uuid: UUID, start: Date, end: Date) async -> ReplaceOutcome {
    guard end > start else { return .failed }
    guard canWriteWorkouts else { return .denied }
    guard let stored = await workouts(matching: HKQuery.predicateForObject(with: uuid)) else {
      return .failed
    }
    if let found = stored.first, writer(of: found) != .phone { return .notOurs }
    guard let leftovers = await replacements(of: uuid) else { return .failed }

    // The entry to replace: the stored one, or, when a cut-short replace
    // already deleted it, the one that replace saved in its place.
    guard let old = stored.first ?? leftovers.first else { return .missing }
    for extra in leftovers where extra.uuid != old.uuid {
      guard await discard(extra) else { return .failed }
    }

    // Read while the old workout still exists: once it is deleted, nothing
    // says which energy sample was its.
    guard let oldEnergy = await ownEnergySamples(of: old) else { return .failed }
    // The workout's own total, or, when HealthKit has none to give, the sum of
    // the samples about to be deleted, so the energy is never dropped with them.
    let energy = statisticsEnergy(of: old) ?? Self.totalKcal(of: oldEnergy)

    // An estimate stays marked as one when the entry moves.
    let estimated = (old.metadata?[Self.estimatedKey] as? NSNumber)?.boolValue ?? false
    guard
      let new = try? await save(
        start: start, end: end, energyKcal: energy, estimated: estimated, replacing: old.uuid)
    else { return .failed }

    do {
      try await store.delete(old)
    } catch {
      // Two entries for one workout would be worse than the old times: take
      // the new one back and leave Health as it was.
      await discard(new)
      return .failed
    }
    // The old energy sample would otherwise be counted alongside the new one.
    if !oldEnergy.isEmpty {
      try? await store.delete(oldEnergy)
    }
    return .replaced(new.uuid)
  }

  // MARK: Helpers

  private func energyKcal(of workout: HKWorkout) -> Double {
    statisticsEnergy(of: workout) ?? 0
  }

  /// The workout's active-energy total as HealthKit reports it, or nil when it
  /// reports none.
  private func statisticsEnergy(of workout: HKWorkout) -> Double? {
    guard let energyType else { return nil }
    return workout.statistics(for: energyType)?.sumQuantity()?.doubleValue(for: .kilocalorie())
  }

  private static func totalKcal(of samples: [HKSample]) -> Double {
    samples
      .compactMap { ($0 as? HKQuantitySample)?.quantity.doubleValue(for: .kilocalorie()) }
      .reduce(0, +)
  }

  /// Nil when the query failed, which is not the same as finding none.
  private func workouts(matching predicate: NSPredicate) async -> [HKWorkout]? {
    await samples(of: HKObjectType.workoutType(), matching: predicate)?
      .compactMap { $0 as? HKWorkout }
  }

  /// The phone-written entries `replace` saved in place of `uuid`: at most one,
  /// and only when a replace was cut short. Nil when the query failed.
  private func replacements(of uuid: UUID) async -> [HKWorkout]? {
    let predicate = HKQuery.predicateForObjects(
      withMetadataKey: Self.replacesKey, allowedValues: [uuid.uuidString]
    )
    return await workouts(matching: predicate)?.filter { writer(of: $0) == .phone }
  }

  /// The energy samples this app saved with a workout it built. Never another
  /// source's: those are not ours to delete, and HealthKit would refuse anyway.
  /// Nil when the query failed.
  private func ownEnergySamples(of workout: HKWorkout) async -> [HKSample]? {
    guard let energyType else { return [] }
    let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
      HKQuery.predicateForObjects(from: workout),
      HKQuery.predicateForObjects(from: HKSource.default()),
    ])
    return await samples(of: energyType, matching: predicate)
  }

  /// The samples matching a predicate, or nil when HealthKit could not answer
  /// (protected data while the phone is locked, above all). An empty array is
  /// a real "there are none"; callers must not read nil as that.
  private func samples(of type: HKSampleType, matching predicate: NSPredicate) async -> [HKSample]? {
    await withCheckedContinuation { continuation in
      let query = HKSampleQuery(
        sampleType: type,
        predicate: predicate,
        limit: HKObjectQueryNoLimit,
        sortDescriptors: nil
      ) { _, samples, error in
        continuation.resume(returning: error == nil ? samples : nil)
      }
      store.execute(query)
    }
  }

  /// Deletes a workout this app saved, and its energy. False when the workout
  /// is still there.
  @discardableResult
  private func discard(_ workout: HKWorkout) async -> Bool {
    // Not knowing the energy samples is no reason to keep the workout.
    let energy = await ownEnergySamples(of: workout) ?? []
    do {
      try await store.delete(workout)
    } catch {
      return false
    }
    if !energy.isEmpty {
      try? await store.delete(energy)
    }
    return true
  }
}
