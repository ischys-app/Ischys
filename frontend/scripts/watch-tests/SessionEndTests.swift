// Tests for targets/ischys-watch/SessionEnd.swift — ending a session once, and
// cleaning up one that never reports it ended. Run with: npm run test:watch
import Foundation

var failures = 0

func check(_ name: String, _ body: () -> Bool) {
  if body() {
    print("ok   \(name)")
  } else {
    print("FAIL \(name)")
    failures += 1
  }
}

let t0 = Date(timeIntervalSince1970: 1_700_000_000)
func at(_ seconds: TimeInterval) -> Date { t0.addingTimeInterval(seconds) }

check("the first request ends the session") {
  var e = SessionEnd()
  return e.request(discard: false, now: t0) && e.isEnding
}

check("a second request does not end it again") {
  // Discard on the wrist, then the phone's echo of it a moment later.
  var e = SessionEnd()
  let first = e.request(discard: true, now: t0)
  let echo = e.request(discard: true, now: at(1.6))
  return first && !echo
}

check("a plain end saves") {
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  return e.settle() == .save
}

check("a discard throws the recording away") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: t0)
  return e.settle() == .discard
}

check("a discard is not undone by a stop that arrives behind it") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: t0)
  _ = e.request(discard: false, now: at(1))
  return e.settle() == .discard
}

check("a discard that follows an end still discards") {
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  _ = e.request(discard: true, now: at(1))
  return e.settle() == .discard
}

check("a session of a few seconds is not saved") {
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  return e.settle(tooShort: true) == .discard
}

check("an end HealthKit confirms in time never times out") {
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  let early = e.timedOut(now: at(2))
  _ = e.settle()
  return !early && !e.timedOut(now: at(60))
}

check("an end that is never confirmed times out") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: t0)
  return !e.timedOut(now: at(SessionEnd.timeout - 0.1)) && e.timedOut(now: at(SessionEnd.timeout))
}

check("the timeout discards what was to be discarded, once") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: t0)
  let cleaned = e.settle()
  // HealthKit's confirmation, turning up after all: nothing left to do, and
  // above all no second chance to save.
  let late = e.settle()
  return cleaned == .discard && late == nil && !e.isEnding
}

check("nothing can be asked of a session that has been dealt with") {
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  _ = e.settle()
  return !e.request(discard: true, now: at(10))
}

check("a session that was never asked to end does not time out") {
  SessionEnd().timedOut(now: at(1_000)) == false
}

check("a session ended without being asked is saved") {
  // HealthKit ended it on its own; the recording is kept, as before.
  var e = SessionEnd()
  return e.settle() == .save
}

check("a clock set back does not stretch the wait") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: at(100))
  return e.timedOut(now: at(40))
}

// --- a finish started on the phone (#167) ---

check("a session told to stop is one the Watch will save") {
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  return e.keepsRecording
}

check("a session told to discard is not one the Watch will save") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: t0)
  return !e.keepsRecording
}

check("a stop arriving behind a discard does not make the Watch claim a save") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: t0)
  _ = e.request(discard: false, now: at(1))
  return !e.keepsRecording
}

check("a save the Watch promised but did not make is reported") {
  // Too short, or HealthKit never confirmed the end: the recording is thrown
  // away although the phone was told it would be saved.
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  let outcome = e.settle(tooShort: true)
  return outcome == .discard && e.missedSave(.discard)
}

check("a discard the user asked for is not a missed save") {
  var e = SessionEnd()
  _ = e.request(discard: true, now: t0)
  return !e.missedSave(.discard)
}

check("a save that went ahead is not a missed save") {
  var e = SessionEnd()
  _ = e.request(discard: false, now: t0)
  return !e.missedSave(.save)
}

let sent = at(0)

check("a command with no send time ends the session, as before") {
  SessionEnd.commandApplies(sentAt: nil, sessionStart: at(-600))
}

check("a command for the workout that was running ends it") {
  SessionEnd.commandApplies(sentAt: sent, sessionStart: at(-1_800))
}

check("a command with no session running applies (it only leaves the pages)") {
  SessionEnd.commandApplies(sentAt: sent, sessionStart: nil)
}

check("a queued command from an earlier workout leaves a newer session alone") {
  // Finished on the phone with the Watch out of reach; the queued command is
  // delivered only after the next workout has started recording.
  !SessionEnd.commandApplies(sentAt: sent, sessionStart: at(300))
}

check("a session started a moment after the command, within clock skew, still ends") {
  SessionEnd.commandApplies(sentAt: sent, sessionStart: at(1))
}

// --- a save still in flight after the session was closed (#167) ---

check("with no save in flight, a phone stop is not told one is being made") {
  !SaveInFlight().answersSaving(sentAt: sent)
}

check("a save started by close and not finished: the phone is told it is being made") {
  // The session was ended on the wrist moments before; its save is under way
  // when the phone's stop arrives.
  var s = SaveInFlight()
  s.began(sessionStart: at(-1_800))
  return s.answersSaving(sentAt: sent)
}

check("once the save has finished, a phone stop is not told one is being made") {
  var s = SaveInFlight()
  s.began(sessionStart: at(-1_800))
  s.finished()
  return !s.answersSaving(sentAt: sent)
}

check("a stop from an older workout, queued, is not told about a later one's save") {
  var s = SaveInFlight()
  s.began(sessionStart: at(300))
  return !s.answersSaving(sentAt: sent)
}

check("a stop with no send time is told about a save in flight, as before") {
  var s = SaveInFlight()
  s.began(sessionStart: at(-1_800))
  return s.answersSaving(sentAt: nil)
}

check("two saves in flight: one finishing leaves the other reported") {
  var s = SaveInFlight()
  s.began(sessionStart: at(-3_600))
  s.began(sessionStart: at(-1_800))
  s.finished()
  return s.answersSaving(sentAt: sent)
}

check("a finish reported more often than saves began does not go below none") {
  var s = SaveInFlight()
  s.finished()
  s.began(sessionStart: at(-1_800))
  return s.answersSaving(sentAt: sent)
}

check("a save HealthKit never answered stops being reported after a while") {
  // Its completion lost, the count would otherwise say "saving" for good.
  var s = SaveInFlight()
  s.began(sessionStart: at(-1_800), now: at(-1))
  return s.answersSaving(sentAt: sent, now: at(-1) + 5)
    && !s.answersSaving(sentAt: sent, now: at(-1) + SaveInFlight.limit + 1)
}

if failures > 0 {
  print("\(failures) failed")
  exit(1)
}
print("all passed")
