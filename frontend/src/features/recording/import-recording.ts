import * as DocumentPicker from 'expo-document-picker';
import { reportError } from '@/lib/diagnostics';
import { deviceFiles } from '@/lib/files';
import { UnsupportedAudioError } from '../audio/audio.types';
import { openAudio } from '../audio/open-audio';
import { runNoteQueue } from '../notes/note-queue';
import { useSettings } from '../settings/settings.store';
import { RECORDING_PREFIX } from '../teachings/teaching-files';
import { useTeachings } from '../teachings/teachings.store';

export type ImportResult =
  { outcome: 'added'; teachingId: string } | { outcome: 'cancelled' | 'unreadable' | 'failed' };

const EXTENSIONS_BY_TYPE: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

function findExtension(name: string, mimeType: string | undefined): string {
  const fromName = name.includes('.') ? name.split('.').at(-1)?.toLowerCase() : undefined;
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  return EXTENSIONS_BY_TYPE[mimeType ?? ''] ?? 'audio';
}

/** Brings in an existing recording or video, which then goes through the same steps as a live one. */
export async function importRecording(): Promise<ImportResult> {
  let audioFile = '';
  try {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'video/*'] });
    if (picked.canceled) return { outcome: 'cancelled' };

    const { uri, name, mimeType, lastModified } = picked.assets[0];
    const id = `${RECORDING_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const extension = findExtension(name, mimeType);
    audioFile = `${id}.${extension}`;
    await deviceFiles.importRecording(uri, audioFile);

    const recording = await deviceFiles.openRecording(audioFile);
    let durationSeconds: number;
    try {
      durationSeconds = openAudio(recording, extension).durationSeconds;
    } finally {
      recording.close();
    }

    await useTeachings.getState().add({
      id,
      title: '',
      teacher: useSettings.getState().usualTeacher,
      recordedAt: new Date(lastModified || Date.now()).toISOString(),
      source: 'upload',
      audioFile,
      durationSeconds,
      status: 'waiting',
      waitReason: 'queue',
    });
    void runNoteQueue();
    return { outcome: 'added', teachingId: id };
  } catch (error) {
    reportError('import recording', error);
    if (audioFile) await deviceFiles.deleteRecording(audioFile).catch(() => {});
    return { outcome: error instanceof UnsupportedAudioError ? 'unreadable' : 'failed' };
  }
}
