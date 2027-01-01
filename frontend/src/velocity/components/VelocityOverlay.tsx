/** Over the camera and the video: exercise, load, rep count and the latest rep's mean velocity. */
import { StyleSheet, Text, View } from 'react-native';

import { font } from '../../theme/tokens';
import { lossBand, summarize, type VelocityRep } from '../logic';

const BAND = { fresh: '#2DD881', working: '#FFC24B', grinding: '#FF4D4D' } as const;

type Props = {
  exercise: string;
  /** Weight as shown, with its unit, e.g. "140 kg". Empty hides it. */
  load: string;
  reps: readonly VelocityRep[];
  /** Why the velocity stop fired for this set, if it did. */
  stopped?: string;
};

export function VelocityOverlay({ exercise, load, reps, stopped }: Props) {
  const last = reps[reps.length - 1];
  const s = summarize(reps);
  const tint = BAND[lossBand(s?.lossPct ?? null)];
  return (
    <View style={styles.wrap} pointerEvents="none">
      <View style={styles.card}>
        <Text style={styles.exercise} numberOfLines={1}>
          {exercise}
        </Text>
        <Text style={styles.load}>
          {load}
          {reps.length ? `${load ? '  ·  ' : ''}rep ${reps.length}` : ''}
        </Text>
        <Text style={[styles.velocity, { color: last ? tint : '#F4F4F5' }]}>
          {last ? last.meanVelocity.toFixed(2) : '-.--'}
        </Text>
        <Text style={styles.caption}>Mean velocity (m/s)</Text>
        {stopped ? (
          <View style={styles.stop}>
            <Text style={styles.stopTitle}>RACK IT</Text>
            <Text style={styles.stopText}>{stopped}</Text>
          </View>
        ) : null}
      </View>
      {reps.length > 1 && (
        <View style={styles.list}>
          {reps.map((r, i) => (
            <Text key={r.deviceRepId} style={styles.listItem}>
              {i + 1}) {r.meanVelocity.toFixed(2)} m/s
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 14, bottom: 130, alignItems: 'flex-start' },
  card: {
    backgroundColor: 'rgba(10,10,11,0.82)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    minWidth: 160,
  },
  exercise: { color: '#97979E', fontFamily: font.bodyMedium, fontSize: 13, maxWidth: 190 },
  load: { color: '#F4F4F5', fontFamily: font.monoSemi, fontSize: 19, marginTop: 2 },
  velocity: { fontFamily: font.monoBold, fontSize: 52, lineHeight: 60 },
  caption: { color: '#97979E', fontFamily: font.bodyRegular, fontSize: 12 },
  stop: { marginTop: 8, backgroundColor: '#FF4D4D', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center' },
  stopTitle: { color: '#fff', fontFamily: font.monoBold, fontSize: 20 },
  stopText: { color: '#fff', fontFamily: font.bodyMedium, fontSize: 11, maxWidth: 180, textAlign: 'center' },
  list: { marginTop: 8 },
  listItem: {
    color: '#F4F4F5',
    fontFamily: font.monoSemi,
    fontSize: 15,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 4,
  },
});
