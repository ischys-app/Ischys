/**
 * play a set's video with the velocity overlay in step with it
 * (each rep appears at the moment it happened). Share the raw video, or delete it.
 */
import { useEvent } from 'expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font } from '../../../src/theme/tokens';
import { VelocityOverlay } from '../../../src/velocity/components/VelocityOverlay';
import { saveVideo } from '../../../src/velocity/data';
import type { VelocityRep } from '../../../src/velocity/logic';
import { velocityStore } from '../../../src/velocity/state';
import { deleteVideoFile } from '../../../src/velocity/videoFiles';

export default function VelocityVideo() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ setId: string }>();
  const setId = Array.isArray(params.setId) ? params.setId[0] : params.setId;
  const video = velocityStore.use((s) => s.videos[setId]);
  const reps = velocityStore.use((s) => s.reps[setId]);
  const target = velocityStore.use((s) => s.target);

  if (!video) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.msg}>This set has no video.</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
      </View>
    );
  }

  const share = async () => {
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
      await Sharing.shareAsync(video.uri, { mimeType: 'video/mp4', dialogTitle: 'Share set video' });
    } catch (e) {
      Alert.alert('Could not share', e instanceof Error ? e.message : String(e));
    }
  };

  const remove = () =>
    Alert.alert('Delete this video?', 'The reps and velocity stay on the set.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteVideoFile(video.uri);
          try {
            saveVideo(setId, null);
          } catch {
            // removed from memory regardless
          }
          velocityStore.set((s) => {
            const videos = { ...s.videos };
            delete videos[setId];
            return { videos };
          });
          router.back();
        },
      },
    ]);

  return (
    <View style={styles.screen}>
      <Player
        uri={video.uri}
        reps={reps ?? []}
        // The set's name isn't stored with the video; show it when it's the one in focus.
        exercise={target && target.setId === setId ? target.exerciseName : ''}
      />
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Close">
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <View style={[styles.actions, { paddingTop: insets.top + 8 }]}>
        <Pressable style={styles.action} onPress={share}>
          <Text style={styles.actionText}>Share video</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={remove}>
          <Text style={[styles.actionText, { color: '#FF4D4D' }]}>Delete video</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Player({ uri, reps, exercise }: { uri: string; reps: readonly VelocityRep[]; exercise: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.1;
    p.play();
  });
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: 0,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  // Reps recorded with the video appear as the video reaches them; reps without
  // a video time (logged before recording began) are left out.
  const shown = reps.filter((r) => r.videoTime !== undefined && r.videoTime <= currentTime);
  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls />
      <VelocityOverlay exercise={exercise} load="" reps={shown} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  msg: { color: '#F4F4F5', fontFamily: font.bodyRegular, fontSize: 16 },
  link: { color: '#97979E', fontFamily: font.bodyMedium, fontSize: 16 },
  top: { position: 'absolute', top: 0, left: 0, paddingHorizontal: 14 },
  close: { color: '#fff', fontSize: 26, width: 32, textAlign: 'center' },
  actions: { position: 'absolute', top: 0, right: 0, paddingHorizontal: 14, gap: 8, alignItems: 'flex-end' },
  action: { backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  actionText: { color: '#fff', fontFamily: font.bodyMedium, fontSize: 14 },
});
