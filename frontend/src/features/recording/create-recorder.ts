import { AudioModule, type AudioRecorder, type RecordingOptions } from 'expo-audio';

/** A recorder that belongs to the app rather than to one screen. */
export function createRecorder(options: Partial<RecordingOptions>): AudioRecorder {
  return new AudioModule.AudioRecorder(options);
}
