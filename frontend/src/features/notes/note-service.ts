import kingJamesText from '../../../assets/scripture/kjv.txt';
import { Asset } from 'expo-asset';
import { fetch as streamingFetch } from 'expo/fetch';
import { deviceFiles } from '@/lib/files';
import { openAudio } from '../audio/open-audio';
import { readBible, type Bible } from '../scripture/bible';
import { useSettings } from '../settings/settings.store';
import { loadTranscript, saveTranscript } from '../teachings/teaching-files';
import type { Teaching } from '../teachings/teaching.types';
import type { Note } from './note.types';
import { prepareNote, type PreparationProgress } from './prepare-note';
import { createServiceClient } from './service-client';

export interface NoteServiceEvents {
  onDuration(seconds: number): void;
  onDraft(note: Note, teacher: string): Promise<void>;
  onProgress(progress: PreparationProgress): void;
}

export interface NoteService {
  prepare(teaching: Teaching, events: NoteServiceEvents): Promise<Note>;
}

let bible: Promise<Bible> | null = null;

export function loadBible(): Promise<Bible> {
  bible ??= (async () => {
    const [asset] = await Asset.loadAsync(kingJamesText);
    return readBible(await deviceFiles.readAsset(asset.localUri ?? asset.uri));
  })();
  bible.catch(() => (bible = null));
  return bible;
}

/**
 * Prepares notes on this phone with the team's own keys. When team accounts are
 * connected, a service that calls the church's server takes this one's place.
 */
export const deviceNoteService: NoteService = {
  async prepare(teaching, { onDuration, onDraft, onProgress }) {
    const recording = await deviceFiles.openRecording(teaching.audioFile);
    try {
      const extension = teaching.audioFile.split('.').at(-1) ?? '';
      return await prepareNote(
        createServiceClient(useSettings.getState().keys, streamingFetch),
        () => {
          const audio = openAudio(recording, extension, teaching.durationSeconds || undefined);
          onDuration(audio.durationSeconds);
          return audio;
        },
        loadBible,
        {
          transcript: await loadTranscript(teaching.id),
          draft: teaching.draft ?? null,
          saveTranscript: (transcript) => saveTranscript(teaching.id, transcript),
          saveDraft: onDraft,
        },
        onProgress,
      );
    } finally {
      recording.close();
    }
  },
};
