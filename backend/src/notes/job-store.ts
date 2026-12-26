import { clipSchema } from '@shared/teachings/teaching-row';
import { z } from 'zod';
import type { Supabase } from '../lib/supabase';
import type { JobStore, JobTeaching } from './run-job';

const teachingSchema = z.object({
  id: z.string(),
  title: z.string(),
  teacher: z.string(),
  clips: z.array(clipSchema),
  version: z.number(),
});

const answerSchema = z.array(
  z.object({
    status_code: z.number().nullable(),
    content: z.string().nullable(),
    timed_out: z.boolean().nullable(),
    error_message: z.string().nullable(),
  }),
);

export async function loadTeaching(supabase: Supabase, id: string): Promise<JobTeaching | null> {
  const rows = await supabase.call(
    `/rest/v1/teachings?id=eq.${encodeURIComponent(id)}&select=id,title,teacher,clips,version`,
  );
  return z.array(teachingSchema).parse(rows)[0] ?? null;
}

/** Keeps a job's progress in the project's database and storage. */
export function createJobStore(supabase: Supabase): JobStore {
  const patch = (table: string, column: string, id: string, body: object) =>
    supabase.call(`/rest/v1/${table}?${column}=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
      prefer: 'return=minimal',
    });
  const saveTeaching = async (id: string, changes: Record<string, unknown>) => {
    if (Object.keys(changes).length === 0) return;
    await patch('teachings', 'id', id, { ...changes, updated_at: new Date().toISOString() });
  };

  return {
    saveTeaching,
    async readClip(teachingId, { name, mimeType, startSeconds }) {
      if (!/^clip-\d{3}\.[a-z0-9]{2,5}$/.test(name)) return null;
      const bytes = await supabase.download(`recordings/${teachingId}/${name}`);
      return bytes && { bytes, mimeType, fileName: name, startSeconds };
    },
    async saveJob(teachingId, changes) {
      await patch('jobs', 'teaching_id', teachingId, changes);
    },
    async finish(teachingId, changes) {
      const [current] = z
        .array(z.object({ version: z.number() }))
        .parse(
          await supabase.call(
            `/rest/v1/teachings?id=eq.${encodeURIComponent(teachingId)}&select=version`,
          ),
        );
      if (current) await saveTeaching(teachingId, { ...changes, version: current.version + 1 });
      if (changes.status !== 'failed') {
        await supabase.call(`/rest/v1/jobs?teaching_id=eq.${encodeURIComponent(teachingId)}`, {
          method: 'DELETE',
          prefer: 'return=minimal',
        });
        return;
      }
      // A failed job keeps what it heard, and rests until somebody taps "Try again".
      await patch('jobs', 'teaching_id', teachingId, { next_run_at: 'infinity' });
    },
    async startRequest({ url, headers, body }) {
      return z
        .number()
        .parse(
          await supabase.rpc('start_request', { p_url: url, p_headers: headers, p_body: body }),
        );
    },
    async readAnswer(requestId) {
      return answerSchema.parse(await supabase.rpc('read_request', { p_id: requestId }))[0] ?? null;
    },
    async reportProblem(place, detail) {
      await supabase
        .call('/rest/v1/problems', {
          method: 'POST',
          body: { place: place.slice(0, 200), detail: detail.slice(0, 2000) },
          prefer: 'return=minimal',
        })
        .catch(() => {});
    },
  };
}
