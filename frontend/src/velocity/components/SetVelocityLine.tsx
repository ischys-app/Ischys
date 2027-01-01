/**
 * Under a set row: the sensor's numbers for that set ("0.52 m/s · 54 cm · 31%
 * loss"), the live rep list while it fills, and a link to its video. Renders
 * nothing for a set without sensor data, so a workout logged by hand looks
 * exactly like stock Ischys.
 */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, themed } from '../../theme/tokens';
import { useThemed } from '../../theme/ThemeProvider';
import type { Readiness } from '../history';
import { detailLine, lossBand, summarize, summaryLine } from '../logic';

// Functions, so the colours follow the theme at render time.
const NOTE_TINT: Record<Readiness['level'], () => string> = {
  push: () => color.success,
  par: () => color.text2,
  easy: () => color.warning,
  'back-off': () => color.error,
};
import { velocityStore } from '../state';

export function SetVelocityLine({ setId, live, note }: { setId: string; live: boolean; note?: Readiness | null }) {
  useThemed();
  const router = useRouter();
  const reps = velocityStore.use((s) => s.reps[setId]);
  const video = velocityStore.use((s) => s.videos[setId]);
  const stopped = velocityStore.use((s) => s.stopped[setId]);
  const s = summarize(reps);
  if (!s && !video) return null;
  const band = lossBand(s?.lossPct ?? null);
  const tint = band === 'fresh' ? color.success : band === 'working' ? color.warning : color.error;
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {s ? (
          <Text style={styles.line}>
            <Text style={{ color: tint }}>{s.best.toFixed(2)} m/s</Text>
            {summaryLine(s).slice(`${s.best.toFixed(2)} m/s`.length)}
          </Text>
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
      {stopped ? <Text style={styles.stop}>■ VELOCITY STOP · {stopped}</Text> : null}
      {live && reps && reps.length > 0 ? (
        <Text style={styles.reps}>{reps.map((r) => r.meanVelocity.toFixed(2)).join('  ')}</Text>
      ) : null}
      {note ? (
        <View style={[styles.note, { borderColor: NOTE_TINT[note.level]() }]}>
          <Text style={[styles.noteText, { color: NOTE_TINT[note.level]() }]}>{note.message}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    wrap: { paddingLeft: 48, paddingRight: 12, paddingBottom: 6, gap: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
    line: { fontFamily: font.monoMedium, fontSize: 12, color: color.text2 },
    video: { fontFamily: font.bodyMedium, fontSize: 12, color: color.accent },
    reps: { fontFamily: font.monoRegular, fontSize: 11, color: color.text3 },
    stop: { fontFamily: font.monoMedium, fontSize: 11, color: color.error, marginTop: 2 },
    note: { borderLeftWidth: 2, paddingLeft: 8, marginTop: 4 },
    noteText: { fontFamily: font.bodyMedium, fontSize: 12, lineHeight: 17 },
  }),
);
