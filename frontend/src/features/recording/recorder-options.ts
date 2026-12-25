import type { RecordingOptions } from 'expo-audio';
import { Platform } from 'react-native';

/**
 * Speech quality in a streaming AAC file. It has no closing index, so everything
 * recorded before a crash, a dead battery or a force-stop stays readable. Two
 * hours take about 30 MB.
 */
const SHARED = {
  extension: '.aac',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
} as const;

const ANDROID = {
  outputFormat: 'aac_adts',
  audioEncoder: 'aac',
  audioSource: 'voice_recognition',
} as const;

const IOS = { outputFormat: 'aac ', audioQuality: 96 } as const;
const WEB = { extension: '.webm', mimeType: 'audio/webm', bitsPerSecond: 32000 } as const;

export const RECORDING_EXTENSION = Platform.OS === 'web' ? WEB.extension : SHARED.extension;

export function recorderOptions(fileName: string): Partial<RecordingOptions> {
  return {
    ...SHARED,
    directory: 'document',
    fileName,
    ...Platform.select<object>({ android: ANDROID, ios: IOS, default: WEB }),
  };
}
