import { AudioModule, type AudioRecorder, type RecordingOptions } from 'expo-audio';

const { AudioRecorderWeb } = AudioModule as unknown as {
  AudioRecorderWeb: new (options: Partial<RecordingOptions>) => AudioRecorder;
};

export function createRecorder(options: Partial<RecordingOptions>): AudioRecorder {
  return new AudioRecorderWeb(options);
}
