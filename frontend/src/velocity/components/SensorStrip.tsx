/**
 * The velocity strip at the top of the Active Workout list: sensor status
 * (tap to manage it), the camera button, and while a set is filling, how long
 * until the quiet sensor ends it (tap to end it now).
 */
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { sensor } from '../sensor';

import { color, font, themed, withAlpha } from '../../theme/tokens';
import { useThemed } from '../../theme/ThemeProvider';
import { sensorStore, velocityStore, type SensorStatus } from '../state';

const LABEL: Record<SensorStatus, string> = {
  bluetoothOff: 'Bluetooth is off',
  disconnected: 'No sensor · tap to connect',
  scanning: 'Searching for the sensor…',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Reconnecting…',
};

type Props = {
  liveSetId: string | null;
  secondsLeft: number | null;
  onCloseNow: () => void;
};

export function SensorStrip({ liveSetId, secondsLeft, onCloseNow }: Props) {
  useThemed();
  const router = useRouter();
  // Starts Bluetooth and reconnects the last sensor the first time a workout opens.
  useEffect(() => sensor.init(), []);
  const status = sensorStore.use((s) => s.status);
  const name = sensorStore.use((s) => s.deviceName);
  const battery = sensorStore.use((s) => s.battery);
  const stopped = velocityStore.use((s) => (liveSetId ? s.stopped[liveSetId] : undefined));
  const connected = status === 'connected';
  const dot = connected ? color.success : status === 'reconnecting' || status === 'connecting' ? color.warning : color.error;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable style={styles.status} onPress={() => router.push('/velocity/device')} accessibilityRole="button">
          <View style={[styles.dot, { backgroundColor: dot }]} />
          <Text style={styles.label} numberOfLines={1}>
            {connected && name ? name : LABEL[status]}
          </Text>
          {connected && battery != null ? <Text style={styles.battery}>{battery}%</Text> : null}
        </Pressable>
        <Pressable
          style={styles.record}
          onPress={() => router.push('/velocity/camera')}
          accessibilityRole="button"
          accessibilityLabel="Record the next set"
        >
          <View style={styles.recDot} />
          <Text style={styles.recText}>Record</Text>
        </Pressable>
      </View>
      {liveSetId && stopped ? (
        <Pressable style={[styles.live, styles.stop]} onPress={onCloseNow} accessibilityRole="button">
          <Text style={styles.stopTitle}>RACK IT · velocity stop</Text>
          <Text style={styles.stopText}>{stopped} · tap to end the set</Text>
        </Pressable>
      ) : liveSetId ? (
        <Pressable style={styles.live} onPress={onCloseNow} accessibilityRole="button">
          <Text style={styles.liveText}>
            Set in progress{secondsLeft != null ? ` · ends in ${secondsLeft}s` : ''} · tap to end now
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    wrap: { gap: 8, marginBottom: 12 },
    stop: { backgroundColor: color.error, borderColor: color.error },
    stopTitle: { fontFamily: font.titleSemi, fontSize: 16, color: '#fff' },
    stopText: { fontFamily: font.bodyMedium, fontSize: 12, color: '#fff' },
    row: { flexDirection: 'row', gap: 8 },
    status: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    dot: { width: 8, height: 8, borderRadius: 4 },
    label: { flex: 1, fontFamily: font.bodyMedium, fontSize: 13, color: color.text1 },
    battery: { fontFamily: font.monoMedium, fontSize: 12, color: color.text2 },
    record: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 12,
      paddingHorizontal: 12,
    },
    recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.error },
    recText: { fontFamily: font.bodyMedium, fontSize: 13, color: color.text1 },
    live: {
      backgroundColor: withAlpha(color.success, 0.14),
      borderRadius: 12,
      paddingVertical: 10,
      alignItems: 'center',
    },
    liveText: { fontFamily: font.bodyMedium, fontSize: 13, color: color.success },
  }),
);
