/** connect the RepOne sensor, try the demo sensor, set the end-set timeout. */
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { color, font, themed, withAlpha } from '../../src/theme/tokens';
import { useThemed } from '../../src/theme/ThemeProvider';
import { ScreenHeader } from '../../src/velocity/components/ScreenHeader';
import { FLOOR_OPTIONS, LOSS_OPTIONS, TIMEOUT_OPTIONS } from '../../src/velocity/logic';
import { sensor } from '../../src/velocity/sensor';
import { sensorStore, setTimeoutSec, setVelocityStop, velocityStore } from '../../src/velocity/state';

export default function VelocityDevice() {
  useThemed();
  const s = sensorStore.use((x) => x);
  const timeout = velocityStore.use((x) => x.timeoutSec);
  const stop = velocityStore.use((x) => x.velocityStop);

  useEffect(() => {
    sensor.init();
    return () => {
      void sensor.stopScan();
    };
  }, []);

  const connected = s.status === 'connected';

  return (
    <View style={styles.root}>
      <ScreenHeader title="Velocity sensor" />
      <ScrollView contentContainerStyle={styles.content}>
        {connected ? (
          <View style={styles.card}>
            <Text style={styles.big}>{s.deviceName}</Text>
            <Text style={styles.muted}>
              {s.battery != null ? `Battery ${s.battery}%` : 'Battery unknown'}
              {s.firmware ? ` · firmware ${s.firmware}` : ''}
            </Text>
            <Pressable style={[styles.button, styles.buttonQuiet]} onPress={() => void sensor.disconnect()}>
              <Text style={[styles.buttonText, { color: color.error }]}>Disconnect</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.muted}>
              Wake the RepOne (pull the tether) and keep it close. Close the official RepOne app first: the sensor
              talks to one app at a time.
            </Text>
            {s.status === 'bluetoothOff' ? <Text style={styles.error}>Bluetooth is off or not allowed.</Text> : null}
            {s.error ? <Text style={styles.error}>{s.error}</Text> : null}
            {s.found.map((d) => (
              <Pressable key={d.id} style={styles.device} onPress={() => void sensor.connect(d.id, d.name)}>
                <Text style={styles.deviceName}>{d.name}</Text>
                <Text style={styles.muted}>{d.rssi != null ? `Signal ${d.rssi} dBm · ` : ''}tap to connect</Text>
              </Pressable>
            ))}
            {s.status === 'connecting' || s.status === 'reconnecting' ? (
              <Text style={styles.muted}>{s.status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}</Text>
            ) : null}
            <Pressable
              style={styles.button}
              onPress={() => void (s.status === 'scanning' ? sensor.stopScan() : sensor.startScan())}
            >
              <Text style={styles.buttonText}>{s.status === 'scanning' ? 'Stop searching' : 'Search for sensor'}</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.buttonQuiet]} onPress={() => sensor.startDemo()}>
              <Text style={[styles.buttonText, { color: color.text1 }]}>Use demo sensor</Text>
            </Pressable>
          </View>
        )}

        <Text style={styles.section}>End set after no reps for</Text>
        <View style={styles.chips}>
          {TIMEOUT_OPTIONS.map((sec) => (
            <Pressable
              key={sec}
              style={[styles.chip, timeout === sec && styles.chipOn]}
              onPress={() => setTimeoutSec(sec)}
            >
              <Text style={[styles.chipText, timeout === sec && styles.chipTextOn]}>{sec === 0 ? 'Off' : `${sec}s`}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.muted}>
          During a workout, sensor reps fill the next set. When no rep comes for this long the set is ticked done and
          the rest timer starts. Off: tick sets yourself.
        </Text>

        <Text style={styles.section}>Velocity stop</Text>
        <View style={styles.chips}>
          {(
            [
              ['off', 'Off'],
              ['loss', '% loss'],
              ['floor', 'Speed floor'],
            ] as const
          ).map(([mode, label]) => (
            <Pressable
              key={mode}
              style={[styles.chip, stop.mode === mode && styles.chipOn]}
              onPress={() =>
                setVelocityStop(
                  mode === 'loss'
                    ? { mode, lossPct: 20, endSet: stop.endSet }
                    : mode === 'floor'
                      ? { mode, floor: 0.3, endSet: stop.endSet }
                      : { mode, endSet: stop.endSet },
                )
              }
            >
              <Text style={[styles.chipText, stop.mode === mode && styles.chipTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {stop.mode === 'loss' ? (
          <View style={styles.chips}>
            {LOSS_OPTIONS.map((p) => (
              <Pressable
                key={p}
                style={[styles.chip, stop.lossPct === p && styles.chipOn]}
                onPress={() => setVelocityStop({ ...stop, lossPct: p })}
              >
                <Text style={[styles.chipText, stop.lossPct === p && styles.chipTextOn]}>{p}%</Text>
              </Pressable>
            ))}
          </View>
        ) : stop.mode === 'floor' ? (
          <View style={styles.chips}>
            {FLOOR_OPTIONS.map((f) => (
              <Pressable
                key={f}
                style={[styles.chip, stop.floor === f && styles.chipOn]}
                onPress={() => setVelocityStop({ ...stop, floor: f })}
              >
                <Text style={[styles.chipText, stop.floor === f && styles.chipTextOn]}>{f.toFixed(2)} m/s</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {stop.mode !== 'off' ? (
          <View style={styles.chips}>
            {(
              [
                [false, 'Alert only'],
                [true, 'Alert + end set'],
              ] as const
            ).map(([endSet, label]) => (
              <Pressable
                key={label}
                style={[styles.chip, stop.endSet === endSet && styles.chipOn]}
                onPress={() => setVelocityStop({ ...stop, endSet })}
              >
                <Text style={[styles.chipText, stop.endSet === endSet && styles.chipTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Text style={styles.muted}>
          {stop.mode === 'loss'
            ? `Buzzes and shows RACK IT once a rep is ${stop.lossPct}% slower than the set's fastest. ~10–20% keeps you fresh for strength and power; 30–40% for hypertrophy.`
            : stop.mode === 'floor'
              ? `Buzzes and shows RACK IT when a rep is slower than ${stop.floor.toFixed(2)} m/s.`
              : 'Autoregulate sets by bar speed: stop at a % velocity loss, or below a speed floor.'}
          {stop.mode !== 'off' ? ' Warm-ups are never stopped.' : ''}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: color.bg },
    content: { padding: 16, gap: 12, paddingBottom: 48 },
    card: {
      backgroundColor: color.surface1,
      borderWidth: 1,
      borderColor: color.border,
      borderRadius: 16,
      padding: 16,
      gap: 12,
    },
    big: { fontFamily: font.displayBold, fontSize: 20, color: color.text1 },
    muted: { fontFamily: font.bodyRegular, fontSize: 14, lineHeight: 20, color: color.text2 },
    error: { fontFamily: font.bodyMedium, fontSize: 14, color: color.error },
    device: { backgroundColor: color.surface2, borderRadius: 12, padding: 12, gap: 2 },
    deviceName: { fontFamily: font.titleSemi, fontSize: 16, color: color.text1 },
    button: { backgroundColor: color.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
    buttonQuiet: { backgroundColor: color.surface2 },
    buttonText: { fontFamily: font.titleSemi, fontSize: 15, color: color.accentFg },
    section: { fontFamily: font.titleSemi, fontSize: 15, color: color.text1, marginTop: 12 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { backgroundColor: color.surface2, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
    chipOn: { backgroundColor: withAlpha(color.accent, 0.2) },
    chipText: { fontFamily: font.monoMedium, fontSize: 14, color: color.text2 },
    chipTextOn: { color: color.accent },
  }),
);
