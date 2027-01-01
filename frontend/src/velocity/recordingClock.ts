/**
 * Where the camera recording is, in seconds, so a rep can be stamped with its
 * moment in the video. expo-camera reports no progress while recording, so
 * this is the wall clock since recordAsync began: close enough to place an
 * overlay rep (the camera's own start-up lag is a fraction of a second).
 */
let startedAt: number | null = null;

export const recordingClock = {
  start(): void {
    startedAt = Date.now();
  },
  stop(): void {
    startedAt = null;
  },
  /** Seconds into the recording, or undefined when not recording. */
  now(): number | undefined {
    return startedAt == null ? undefined : (Date.now() - startedAt) / 1000;
  },
};
