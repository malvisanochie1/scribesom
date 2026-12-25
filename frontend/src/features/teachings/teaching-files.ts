import { deviceFiles } from '@/lib/files';
import { reportError } from '@/lib/diagnostics';
import { transcriptSchema, type Transcript } from '../notes/note.types';
import { teachingSchema, type Teaching } from './teaching.types';

const TEACHING_SUFFIX = '.teaching.json';
const transcriptName = (id: string) => `${id}.transcript.json`;

export const RECORDING_PREFIX = 'teaching-';

export async function saveTeaching(teaching: Teaching): Promise<void> {
  await deviceFiles.writeRecord(`${teaching.id}${TEACHING_SUFFIX}`, JSON.stringify(teaching));
}

export async function deleteTeachingFiles({ id, audioFile }: Teaching): Promise<void> {
  await deviceFiles.deleteRecord(`${id}${TEACHING_SUFFIX}`);
  await deviceFiles.deleteRecord(transcriptName(id));
  await deviceFiles.deleteRecording(audioFile);
}

export async function saveTranscript(id: string, transcript: Transcript): Promise<void> {
  await deviceFiles.writeRecord(transcriptName(id), JSON.stringify(transcript));
}

export async function loadTranscript(id: string): Promise<Transcript | null> {
  const content = await deviceFiles.readRecord(transcriptName(id));
  if (!content) return null;
  try {
    return transcriptSchema.parse(JSON.parse(content));
  } catch (error) {
    reportError('load transcript', error);
    return null;
  }
}

/** Gives a recording that lost its record a fresh one, so no teaching ever disappears. */
export function recoverTeaching(audioFile: string): Teaching {
  const id = audioFile
    .replace(/\.[^.]*$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-');
  const startedAt = Number(id.match(/\d{13}/)?.[0] ?? Date.now());
  return {
    id,
    title: '',
    teacher: '',
    recordedAt: new Date(startedAt).toISOString(),
    source: 'microphone',
    audioFile,
    durationSeconds: 0,
    status: 'waiting',
    waitReason: 'queue',
  };
}

export async function loadTeachings(): Promise<Teaching[]> {
  const teachings: Teaching[] = [];
  for (const name of await deviceFiles.listRecords()) {
    if (!name.endsWith(TEACHING_SUFFIX)) continue;
    try {
      teachings.push(teachingSchema.parse(JSON.parse((await deviceFiles.readRecord(name)) ?? '')));
    } catch (error) {
      reportError(`load ${name}`, error);
    }
  }

  const recordings = await deviceFiles.listRecordings();
  const known = new Set(teachings.map(({ audioFile }) => audioFile));
  for (const audioFile of recordings) {
    if (audioFile.startsWith(RECORDING_PREFIX) && !known.has(audioFile)) {
      teachings.push(recoverTeaching(audioFile));
    }
  }
  // A record whose recording never started has nothing to show.
  const hasStarted = ({ status, audioFile }: Teaching) =>
    status !== 'recording' || recordings.includes(audioFile);
  await Promise.all(teachings.filter((teaching) => !hasStarted(teaching)).map(deleteTeachingFiles));
  return teachings
    .filter(hasStarted)
    .sort((first, second) => second.recordedAt.localeCompare(first.recordedAt));
}
