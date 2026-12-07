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

/** Health's answer to "is there an entry over this window?": `failed` is "could not ask" (a locked phone), never "none". */
export type EntryLookup<F> = { status: 'found'; found: F } | { status: 'none' } | { status: 'failed' };

/** How long to wait between lookups Health could not answer, and how many to make. */
export const LOOKUP_RETRY_MS = 30_000;
export const LOOKUP_ATTEMPTS = 20;

/**
 * The phone's write step at finish, reached only when the phone is the writer.
 * With a stopped session (totals in hand) it saves the session. When that
 * gives no workout, it asks Health, and writes the fallback entry only on a
 * definite "none": iOS 26.4+ can answer nil workout + nil error while locked
 * and still save, and a locked phone cannot read Health either, so "could not
 * ask" waits (timers wait with the app) and asks again; if Health never
 * answers, nothing is written rather than risk a second entry (the workout's
 * entry is then looked up later, healthEntry.ts `needsLookup`). Without a
 * session, the plain write as before.
 *
 * `saveWorkout(afterSession)`: true when a session was saved (its own samples
 * are already in Health), so the caller writes only the estimate top-up with
 * it; false for the full best-known energy (no session, or one whose stop gave
 * no totals and is discarded).
 * `sessionSettled` is true once the session was saved (or tried to be); when
 * false the caller discards it. Never throws, and writes at most one entry.
 */
export async function phoneEntryWrite<F extends { uuid: string; writer: 'phone' | 'watch' }>(d: {
  phoneTotals: Promise<unknown> | null;
  savePhoneSession: () => Promise<string | null>;
  lookup: () => Promise<EntryLookup<F>>;
  saveWorkout: (afterSession: boolean) => Promise<Saved | null>;
  wait: (ms: number) => Promise<void>;
}): Promise<{ found: F | null; phoneSaved: Saved | null; sessionSettled: boolean }> {
  const plain = (afterSession: boolean) => d.saveWorkout(afterSession).catch(() => null);
  if (!d.phoneTotals) return { found: null, phoneSaved: await plain(false), sessionSettled: false };
  // No totals: the native side had no session to stop (a later start dropped
  // it, or it never attached), so none of its energy can be in Health. The
  // plain write then carries the full best-known value, not just the top-up.
  const totals = await d.phoneTotals.catch(() => null);
  if (totals == null) return { found: null, phoneSaved: await plain(false), sessionSettled: false };

  const uuid = await d.savePhoneSession().catch(() => null);
  if (uuid) return { found: null, phoneSaved: { saved: true, uuid }, sessionSettled: true };
  for (let attempt = 0; attempt < LOOKUP_ATTEMPTS; attempt++) {
    if (attempt > 0) await d.wait(LOOKUP_RETRY_MS);
    const look: EntryLookup<F> = await d.lookup().catch(() => ({ status: 'failed' }) as const);
    if (look.status === 'failed') continue;
    if (look.status === 'found') return { found: look.found, phoneSaved: null, sessionSettled: true };
    return { found: null, phoneSaved: await plain(true), sessionSettled: true };
  }
  return { found: null, phoneSaved: null, sessionSettled: true };
}
