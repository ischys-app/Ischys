/**
 * Under a set row: the sensor's numbers for that set ("0.52 m/s · 54 cm · 31%
 * loss"), its reps as chips (tap one to throw it out), and a link to its video.
 * Tap the numbers for a table of every rep. Renders nothing for a set without
 * sensor data, so a workout logged by hand looks exactly like stock Ischys.
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, themed } from '../../theme/tokens';
import { useThemed } from '../../theme/ThemeProvider';
import type { Readiness } from '../history';
import { detailLine, isMisread, lossBand, summarize, summaryLine } from '../logic';
import { velocityStore } from '../state';
import { SetRepsSheet } from './SetRepsSheet';

// Functions, so the colours follow the theme at render time.
const NOTE_TINT: Record<Readiness['level'], () => string> = {
  push: () => color.success,
  par: () => color.text2,
  easy: () => color.warning,
  'back-off': () => color.error,
};

type Props = {
  setId: string;
  live: boolean;
  note?: Readiness | null;
  /** Throw rep `index` out or bring it back; without it the reps are read-only. */
  onToggleRep?: (setId: string, index: number) => void;
  /** Shown as the rep table's title, e.g. "Axle Deadlift · set 1". */
  title?: string;
  /** "Last time at 140 kg…": shown while the set has no reps yet. */
  before?: string | null;
  /** Left padding, to line up with the screen's set rows (48 in a workout). */
  indent?: number;
  /** "★ NEW 1RM · 182.5 kg" when this set set a new tested 1RM. */
  badge?: string | null;
};

export function SetVelocityLine({ setId, live, note, onToggleRep, title, before, indent = 48, badge }: Props) {
  useThemed();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const reps = velocityStore.use((s) => s.reps[setId]);
  const video = velocityStore.use((s) => s.videos[setId]);
  const stopped = velocityStore.use((s) => s.stopped[setId]);
  const s = summarize(reps);
  if (!s && !video && !reps?.length) {
    return before || badge ? (
      <View style={[styles.wrap, { paddingLeft: indent }]}>
        {badge ? <Text style={styles.badge}>{badge}</Text> : null}
        {before ? <Text style={styles.before}>{before}</Text> : null}
      </View>
    ) : null;
  }
  const band = lossBand(s?.lossPct ?? null);
  const tint = band === 'fresh' ? color.success : band === 'working' ? color.warning : color.error;
  const fastest = s?.best;
  const toggle = onToggleRep ? (i: number) => onToggleRep(setId, i) : undefined;
  return (
    <View style={[styles.wrap, { paddingLeft: indent }]}>
      <View style={styles.row}>
        {reps?.length ? (
          <Pressable
            hitSlop={6}
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Show every rep of this set"
            style={styles.row}
          >
            {s ? (
              <Text style={styles.line}>
                <Text style={{ color: tint }}>{s.best.toFixed(2)} m/s</Text>
                {summaryLine(s).slice(`${s.best.toFixed(2)} m/s`.length)}
              </Text>
            ) : (
              <Text style={styles.line}>No reps count</Text>
            )}
            <Text style={styles.more}>reps ›</Text>
          </Pressable>
        ) : null}
        {video ? (
          <Pressable
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Play this set's video"
            onPress={() => router.push({ pathname: '/velocity/video/[setId]', params: { setId } })}
          >
            <Text style={styles.video}>▶ video</Text>
          </Pressable>
        ) : null}
      </View>
      {s ? <Text style={styles.reps}>{detailLine(s)}</Text> : null}
      {badge ? <Text style={styles.badge}>{badge}</Text> : null}
      {stopped ? <Text style={styles.stop}>■ VELOCITY STOP · {stopped}</Text> : null}
      {reps?.length ? (
        <View style={styles.chips}>
          {reps.map((r, i) => {
            const out = !!r.excluded;
            const bad = isMisread(r);
            return (
              <Pressable
                key={`${r.deviceRepId}-${i}`}
                hitSlop={4}
                disabled={!toggle || bad}
                onPress={() => toggle?.(i)}
                accessibilityRole="button"
                accessibilityLabel={`Rep ${i + 1}, ${r.meanVelocity.toFixed(2)} metres per second, ${out ? 'thrown out, tap to keep' : 'tap to throw out'}`}
                style={[styles.chip, (out || bad) && styles.chipOff]}
              >
                <Text
                  style={[
                    styles.chipText,
                    !out && !bad && r.meanVelocity === fastest && styles.chipBest,
                    (out || bad) && styles.chipTextOff,
                  ]}
                >
                  {r.meanVelocity.toFixed(2)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {live && reps?.length && toggle ? <Text style={styles.hint}>Tap a rep to throw it out</Text> : null}
      {note ? (
        <View style={[styles.note, { borderColor: NOTE_TINT[note.level]() }]}>
          <Text style={[styles.noteText, { color: NOTE_TINT[note.level]() }]}>{note.message}</Text>
        </View>
      ) : null}
      <SetRepsSheet
        visible={open}
        title={title ?? 'Reps'}
        reps={reps}
        onToggle={toggle}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    wrap: { paddingLeft: 48, paddingRight: 12, paddingBottom: 6, gap: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
    line: { fontFamily: font.monoMedium, fontSize: 12, color: color.text2 },
    more: { fontFamily: font.bodyMedium, fontSize: 12, color: color.accent },
    video: { fontFamily: font.bodyMedium, fontSize: 12, color: color.accent },
    reps: { fontFamily: font.monoRegular, fontSize: 11, color: color.text3 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
    chip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: color.surface2 },
    chipOff: { backgroundColor: 'transparent', borderWidth: StyleSheet.hairlineWidth, borderColor: color.border },
    chipText: { fontFamily: font.monoRegular, fontSize: 11, color: color.text2 },
    chipBest: { color: color.success, fontFamily: font.monoMedium },
    chipTextOff: { color: color.text3, textDecorationLine: 'line-through' },
    hint: { fontFamily: font.bodyRegular, fontSize: 11, color: color.text3 },
    badge: { fontFamily: font.monoMedium, fontSize: 11, color: color.success },
    before: { fontFamily: font.monoRegular, fontSize: 11, lineHeight: 16, color: color.text2 },
    stop: { fontFamily: font.monoMedium, fontSize: 11, color: color.error, marginTop: 2 },
    note: { borderLeftWidth: 2, paddingLeft: 8, marginTop: 4 },
    noteText: { fontFamily: font.bodyMedium, fontSize: 12, lineHeight: 17 },
  }),
);
