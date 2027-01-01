/** Set videos on disk: moved out of the camera's cache into the app's documents. */
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';

const dir = () => new Directory(Paths.document, 'velocity-videos');

/** Moves a fresh recording into app storage and returns its new uri. */
export function keepRecording(tempUri: string): string {
  const d = dir();
  if (!d.exists) d.create({ intermediates: true });
  const src = new File(tempUri);
  src.move(new File(d, `set-${Date.now()}.mp4`));
  return src.uri;
}

export function deleteVideoFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
}

/**
 * Adds a copy of the video to the phone's gallery / photo roll. The app keeps
 * its own copy (deleting one leaves the other). Same permission approach as
 * Ischys' ShareWorkoutSheet: Android asks for write access only, since the
 * read permissions are blocked in app.json.
 *
 * Returns false when permission is refused or the save fails.
 */
export async function saveToGallery(uri: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const writeOnly = Platform.OS === 'android';
    const perm = await MediaLibrary.getPermissionsAsync(writeOnly);
    let granted = perm.granted;
    if (!granted && perm.canAskAgain) granted = (await MediaLibrary.requestPermissionsAsync(writeOnly)).granted;
    if (!granted) return false;
    await MediaLibrary.saveToLibraryAsync(uri);
    return true;
  } catch {
    return false;
  }
}
