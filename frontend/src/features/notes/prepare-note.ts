import type { SplittableAudio } from '../audio/audio.types';
import type { Bible } from '../scripture/bible';
import { checkRecording } from './check-recording';
import { checkScriptures } from './check-scriptures';
import type { Note, Transcript } from './note.types';
import type { ServiceClient } from './service-client';
import { NoSpeechError } from './service-error';
import { formatTranscript, transcribe } from './transcribe';
import { writeNote } from './write-note';

export type PreparationStage = 'listening' | 'writing' | 'scriptures' | 'comparing';

export interface PreparationProgress {
  stage: PreparationStage;
  done?: number;
  total?: number;
}

/** Work already finished in an earlier, interrupted run. */
export interface PreparationMemory {
  transcript: Transcript | null;
  draft: Note | null;
  saveTranscript(transcript: Transcript): Promise<void>;
  saveDraft(note: Note, teacher: string): Promise<void>;
}

const FEWEST_WORDS = 25;

export async function prepareNote(
  client: ServiceClient,
  openRecording: () => SplittableAudio,
  loadBible: () => Promise<Bible>,
  memory: PreparationMemory,
  onProgress: (progress: PreparationProgress) => void,
): Promise<Note> {
  let { transcript } = memory;
  onProgress({
    stage: 'listening',
    done: transcript?.clipsDone ?? 0,
    total: transcript?.clipsTotal,
  });
  if (!transcript || transcript.clipsDone < transcript.clipsTotal) {
    transcript = await transcribe(client, openRecording(), transcript, async (progress) => {
      await memory.saveTranscript(progress);
      onProgress({ stage: 'listening', done: progress.clipsDone, total: progress.clipsTotal });
    });
  }

  const text = formatTranscript(transcript.segments);
  if (text.split(/\s+/).length < FEWEST_WORDS) throw new NoSpeechError();

  let { draft } = memory;
  if (!draft) {
    onProgress({ stage: 'writing' });
    const written = await writeNote(client, text);
    draft = written.note;
    await memory.saveDraft(draft, written.teacher);
  }

  onProgress({ stage: 'scriptures' });
  const verified = checkScriptures(await loadBible(), draft);

  onProgress({ stage: 'comparing' });
  return checkRecording(client, verified, text);
}
