import { noteSchema, type Note } from '@shared/notes/note.types';
import { clipSchema, progressSchema, type Clip } from '@shared/teachings/teaching-row';
import { z } from 'zod';
import { RequestError } from '@/lib/request';
import { callProcedure, callServer, downloadFile, uploadFile } from '@/lib/server';
import type { Teaching } from './teaching.types';

const MOST_TEACHINGS = 500;
const NOTES_PER_REQUEST = 20;
const ALREADY_EXISTS = '23505';

const rowSchema = z.object({
  id: z.string(),
  title: z.string(),
  teacher: z.string(),
  recorded_at: z.string(),
  source: z.enum(['microphone', 'upload']),
  duration_seconds: z.coerce.number(),
  clips: z.array(clipSchema),
  status: z.enum(['uploading', 'preparing', 'ready', 'approved', 'failed']),
  progress: progressSchema.nullable().catch(null),
  wait_reason: z.enum(['limit', 'busy', 'service']).nullable(),
  retry_at: z.string().nullable(),
  failure: z.enum(['no-speech', 'unreadable', 'missing-audio', 'unknown']).nullable(),
  version: z.number(),
  created_by: z.string().nullable(),
});

export type TeachingRow = z.infer<typeof rowSchema>;

const ROW_COLUMNS = Object.keys(rowSchema.shape).join(',');
const byId = (id: string) => `id=eq.${encodeURIComponent(id)}`;

/** Everything the team's teaching list needs, without the notes themselves. */
export async function fetchTeachings(): Promise<TeachingRow[]> {
  return z
    .array(rowSchema)
    .parse(
      await callServer(
        `/rest/v1/teachings?select=${ROW_COLUMNS}&order=recorded_at.desc&limit=${MOST_TEACHINGS}`,
      ),
    );
}

export async function fetchNotes(ids: readonly string[]): Promise<Map<string, Note>> {
  const notes = new Map<string, Note>();
  for (let start = 0; start < ids.length; start += NOTES_PER_REQUEST) {
    const list = ids.slice(start, start + NOTES_PER_REQUEST).join(',');
    const rows = z
      .array(z.object({ id: z.string(), note: noteSchema.nullable() }))
      .parse(await callServer(`/rest/v1/teachings?select=id,note&id=in.(${list})`));
    rows.forEach(({ id, note }) => note && notes.set(id, note));
  }
  return notes;
}

/** Tells the server about a teaching. Safe to repeat when an earlier try was cut off. */
export async function createTeaching(teaching: Teaching, clips: readonly Clip[]): Promise<void> {
  try {
    await callServer('/rest/v1/teachings', {
      method: 'POST',
      body: {
        id: teaching.id,
        title: teaching.title.slice(0, 300),
        teacher: teaching.teacher.slice(0, 120),
        recorded_at: teaching.recordedAt,
        source: teaching.source,
        duration_seconds: Math.round(teaching.durationSeconds),
        clips,
      },
    });
  } catch (error) {
    if (!(error instanceof RequestError) || error.code !== ALREADY_EXISTS) throw error;
  }
}

const clipPath = (id: string, name: string) => `recordings/${id}/${name}`;

export function sendClip(id: string, { name, mimeType }: Clip, bytes: Uint8Array<ArrayBuffer>) {
  return uploadFile(clipPath(id, name), bytes, mimeType);
}

export function fetchClip(id: string, { name }: Clip): Promise<Uint8Array<ArrayBuffer>> {
  return downloadFile(clipPath(id, name));
}

export async function submitTeaching(id: string): Promise<void> {
  await callProcedure('submit_teaching', { p_id: id });
}

export async function restartTeaching(id: string): Promise<void> {
  await callProcedure('retry_teaching', { p_id: id });
}

/** Saves the note and returns its new version. Fails when someone else changed it first. */
export async function saveNote({ id, title, teacher, note, status, version }: Teaching) {
  return z.number().parse(
    await callProcedure('save_note', {
      p_id: id,
      p_version: version ?? 1,
      p_title: title.slice(0, 300),
      p_teacher: teacher.slice(0, 120),
      p_note: note,
      p_status: status === 'approved' ? 'approved' : 'ready',
    }),
  );
}

export async function deleteTeaching({ id, clips = [] }: Teaching): Promise<void> {
  if (clips.length > 0) {
    await callServer('/storage/v1/object/recordings', {
      method: 'DELETE',
      body: { prefixes: clips.map(({ name }) => `${id}/${name}`) },
    });
  }
  await callServer(`/rest/v1/teachings?${byId(id)}`, { method: 'DELETE' });
}
