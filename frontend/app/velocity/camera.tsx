/**
 * record the set the sensor is about to fill (or is filling),
 * with a live velocity overlay. Recording stops by itself when that set ends
 * (the end-set timeout ticks it on the workout screen underneath).
 */
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useKeepAwake } from 'expo-keep-awake';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font } from '../../src/theme/tokens';
import { VelocityOverlay } from '../../src/velocity/components/VelocityOverlay';
import { saveVideo } from '../../src/velocity/data';
import { recordingClock } from '../../src/velocity/recordingClock';
import { sensorStore, velocityActions, velocityStore, type VelocityTarget } from '../../src/velocity/state';
import { keepRecording, saveToGallery } from '../../src/velocity/videoFiles';

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export default function VelocityCamera() {
  useKeepAwake();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  // The set being recorded: state to render with, a ref for the async finish.
  const [rec, setRec] = useState<VelocityTarget | null>(null);
  const recRef = useRef<VelocityTarget | null>(null);

  const target = velocityStore.use((s) => s.target);
  const workoutOpen = velocityStore.use((s) => s.workoutOpen);
  const sensorStatus = sensorStore.use((s) => s.status);
  const shown = rec ?? target;
  const allReps = velocityStore.use((s) => (shown ? s.reps[shown.setId] : undefined));
  const stopped = velocityStore.use((s) => (shown ? s.stopped[shown.setId] : undefined));
  const reps = recording ? (allReps ?? []).filter((r) => r.videoTime !== undefined) : (allReps ?? []);

  // The recorded set ended (ticked by the timeout or by hand): stop.
  useEffect(() => {
    if (recording && rec && target?.setId !== rec.setId) camera.current?.stopRecording();
  }, [recording, rec, target?.setId]);

  useEffect(() => () => recordingClock.stop(), []);

  // expo-camera has no progress event: the timer reads the recording clock.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsed(recordingClock.now() ?? 0), 250);
    return () => clearInterval(id);
  }, [recording]);

  if (!camPerm || !micPerm) return <View style={styles.screen} />;

  if (!camPerm.granted || !micPerm.granted) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.msg}>Camera and microphone access are needed to record sets.</Text>
        <Pressable
          style={styles.btn}
          onPress={async () => {
            await requestCam();
            await requestMic();
          }}
        >
          <Text style={styles.btnText}>Allow</Text>
        </Pressable>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
      </View>
    );
  }

  if (!workoutOpen || (!target && !recording)) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.msg}>
          {workoutOpen
            ? 'Every set in this workout is done. Add a set to record it.'
            : 'Start a workout first. The camera records its next set.'}
        </Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
      </View>
    );
  }

  async function start() {
    const t = velocityStore.get().target;
    if (!camera.current || !ready || recording || !t) return;
    recRef.current = t;
    setRec(t);
    setElapsed(0);
    setRecording(true);
    recordingClock.start();
    try {
      const result = await camera.current.recordAsync();
      recordingClock.stop();
      setRecording(false);
      if (result?.uri) finish(result.uri);
    } catch (e) {
      recordingClock.stop();
      setRecording(false);
      recRef.current = null;
      setRec(null);
      Alert.alert('Recording failed', e instanceof Error ? e.message : String(e));
    }
  }

  function finish(tempUri: string) {
    const t = recRef.current;
    recRef.current = null;
    setRec(null);
    if (!t) return;
    // Stopped by hand while the set was still filling: end the set too, so the
    // video and its reps line up.
    const now = velocityStore.get().target;
    if (now?.setId === t.setId && now.live) velocityActions.closeLiveSet?.();
    try {
      const video = { uri: keepRecording(tempUri), recordedAt: Date.now() };
      saveVideo(t.setId, video);
      velocityStore.set((s) => ({ videos: { ...s.videos, [t.setId]: video } }));
      // Also into the phone's gallery; the app keeps its own copy for playback.
      void saveToGallery(video.uri).then((ok) => {
        if (!ok) Alert.alert('Not saved to gallery', 'Allow photo access to save set videos to your gallery.');
      });
      router.replace({ pathname: '/velocity/video/[setId]', params: { setId: t.setId } });
    } catch (e) {
      Alert.alert('Could not save the video', e instanceof Error ? e.message : String(e));
    }
  }

  const stop = () => camera.current?.stopRecording();
  const load = shown?.weightText ? `${shown.weightText} ${shown.unit}` : '';

  return (
    <View style={styles.screen}>
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        facing="back"
        mode="video"
        videoQuality="1080p"
        onCameraReady={() => setReady(true)}
        onMountError={(e) => Alert.alert('Camera error', e.message)}
      />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => (recording ? stop() : router.back())} hitSlop={12}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
        <Text style={styles.sensor} numberOfLines={1}>
          {sensorStatus === 'connected' ? 'Sensor connected' : 'No sensor: video only'}
        </Text>
      </View>

      {recording ? (
        <View style={[styles.rec, { top: insets.top + 56 }]}>
          <View style={styles.recDot} />
          <Text style={styles.recText}>{fmt(elapsed)}</Text>
        </View>
      ) : null}

      <VelocityOverlay exercise={shown?.exerciseName ?? ''} load={load} reps={reps} stopped={stopped} />

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 20 }]}>
        <Pressable
          style={[styles.shutter, recording && styles.shutterOn]}
          disabled={!ready}
          onPress={recording ? stop : start}
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
        >
          <View style={[styles.shutterInner, recording && styles.shutterInnerOn]} />
        </Pressable>
        <Text style={styles.hint}>{recording ? 'Stops by itself when the set ends' : 'Tap to record, then lift'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  msg: { color: '#F4F4F5', fontFamily: font.bodyRegular, fontSize: 16, textAlign: 'center', lineHeight: 22 },
  btn: { backgroundColor: '#F4F4F5', borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12 },
  btnText: { color: '#0B0B0C', fontFamily: font.titleSemi, fontSize: 16 },
  link: { color: '#97979E', fontFamily: font.bodyMedium, fontSize: 16 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  close: { color: '#fff', fontSize: 26, width: 32, textAlign: 'center' },
  sensor: {
    color: '#fff',
    fontFamily: font.bodyMedium,
    fontSize: 13,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    overflow: 'hidden',
  },
  rec: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF4D4D', marginRight: 8 },
  recText: { color: '#fff', fontFamily: font.monoSemi, fontSize: 15 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', gap: 8 },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOn: { borderColor: '#FF4D4D' },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#FF4D4D' },
  shutterInnerOn: { width: 30, height: 30, borderRadius: 6 },
  hint: { color: '#fff', fontFamily: font.bodyMedium, fontSize: 13, textShadowColor: '#000', textShadowRadius: 4 },
});
