/**
 * What happens to the iPhone's own workout session (lib/calorieTracker.ts) when
 * a workout finishes. Pure decisions plus one injected step, so node-tested.
 *
 * The session is a second way for the phone to write its Health entry, never a
 * second entry: it replaces the phone's plain `saveWorkout` at exactly the
 * point where the #167 single-writer handshake (`phoneFinishPlan`,
 * watchFinish.ts; `entryAtFinish`, domain/healthEntry.ts) has already decided
 * that the phone writes. Everywhere else it is discarded.
 */

export type SessionDisposition = 'save' | 'discard';

/** Save the session only when the phone is the writer; otherwise discard it. */
export function sessionDisposition(a: { phoneWrites: boolean }): SessionDisposition {
  return a.phoneWrites ? 'save' : 'discard';
}

export type SessionSaveResult =
  | { kind: 'session'; uuid: string }
  | { kind: 'found'; uuid: string; writer: 'phone' | 'watch' }
  | { kind: 'write' };

/**
 * After the session's save: its workout is the entry; or, when the save gave
 * no workout (iOS 26.4+ can answer nil workout + nil error, mostly while
 * locked, when the workout may in fact be saved), the one Health now has; or,
 * with neither, the plain write.
 */
export function afterSessionSave(
  sessionUuid: string | null,
  refound: { uuid: string; writer: 'phone' | 'watch' } | null,
): SessionSaveResult {
  if (sessionUuid) return { kind: 'session', uuid: sessionUuid };
  if (refound) return { kind: 'found', uuid: refound.uuid, writer: refound.writer };
  return { kind: 'write' };
}

type Saved = { saved: boolean; uuid: string | null };

/**
 * The phone's write step at finish, reached only when the phone is the writer.
 * With a stopped session (totals in hand) it saves the session, then asks
 * Health before any fallback write; without one, the plain write as before.
 *
 * `sessionSettled` is true once the session was saved (or tried to be); when
 * false the caller discards it. Never throws, and writes at most one entry.
 */
export async function phoneEntryWrite<F extends { uuid: string; writer: 'phone' | 'watch' }>(d: {
  phoneTotals: Promise<unknown> | null;
  savePhoneSession: () => Promise<string | null>;
  findWorkout: () => Promise<F | null>;
  saveWorkout: () => Promise<Saved | null>;
}): Promise<{ found: F | null; phoneSaved: Saved | null; sessionSettled: boolean }> {
  const plain = () => d.saveWorkout().catch(() => null);
  const totals = d.phoneTotals ? await d.phoneTotals.catch(() => null) : null;
  if (totals == null) return { found: null, phoneSaved: await plain(), sessionSettled: false };

  const uuid = await d.savePhoneSession().catch(() => null);
  const refound = uuid ? null : await d.findWorkout().catch(() => null);
  const r = afterSessionSave(uuid, refound);
  switch (r.kind) {
    case 'session':
      return { found: null, phoneSaved: { saved: true, uuid: r.uuid }, sessionSettled: true };
    case 'found':
      return { found: refound, phoneSaved: null, sessionSettled: true };
    case 'write':
      return { found: null, phoneSaved: await plain(), sessionSettled: true };
  }
}
