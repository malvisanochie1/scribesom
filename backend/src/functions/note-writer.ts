import compressedKingJames from '../../../shared/scripture/kjv.txt';
import { readBible, type Bible } from '@shared/scripture/bible';
import { z } from 'zod';
import { isSameSecret, reply } from '../lib/http';
import { createSupabase, readSecretKey } from '../lib/supabase';
import { unpack } from '../lib/unpack';
import { createJobStore, loadTeaching } from '../notes/job-store';
import { jobSchema, runJob } from '../notes/run-job';
import { createServiceClient } from '../notes/service-client';
import { tidyRecordings } from '../notes/tidy-recordings';

/** A run may last 150 seconds; new steps stop well before, so the last one can finish. */
const WORKING_TIME_MS = 60_000;

const env = (name: string) => Deno.env.get(name) ?? '';
const keys = { groq: env('GROQ_API_KEY'), gemini: env('GEMINI_API_KEY') };
const supabase = createSupabase(env('SUPABASE_URL'), readSecretKey(Deno.env.get));
const store = createJobStore(supabase);

const taskSchema = z.object({ task: z.literal('tidy') });

let bible: Bible | null = null;

Deno.serve(async (request) => {
  const isAllowed = isSameSecret(
    request.headers.get('x-worker-secret') ?? '',
    env('NOTE_WRITER_SECRET'),
  );
  if (!isAllowed) return reply({ error: 'not_allowed' }, 401);

  const body: unknown = await request.json().catch(() => null);
  if (taskSchema.safeParse(body).success) {
    return reply({ tidied: await tidyRecordings(supabase, Date.now()) });
  }

  const [claimed] = z.array(z.unknown()).parse(await supabase.rpc('claim_job'));
  if (!claimed) return reply({ outcome: 'idle' });

  const { teaching_id: teachingId } = z.object({ teaching_id: z.string() }).parse(claimed);
  const release = (nextRunAt?: string) =>
    supabase.call(`/rest/v1/jobs?teaching_id=eq.${encodeURIComponent(teachingId)}`, {
      method: 'PATCH',
      body: { locked_until: null, ...(nextRunAt ? { next_run_at: nextRunAt } : {}) },
      prefer: 'return=minimal',
    });

  try {
    const teaching = await loadTeaching(supabase, teachingId);
    if (!teaching) return reply({ outcome: 'gone' });
    const outcome = await runJob(jobSchema.parse(claimed), teaching, {
      store,
      client: createServiceClient(keys, fetch),
      geminiKey: keys.gemini,
      bible: async () => (bible ??= readBible(await unpack(compressedKingJames))),
      now: Date.now,
      deadline: Date.now() + WORKING_TIME_MS,
    });
    await release();
    return reply({ outcome });
  } catch (error) {
    await store.reportProblem(`note writer ${teachingId}`, String(error));
    await release(new Date(Date.now() + 60_000).toISOString());
    return reply({ outcome: 'interrupted' }, 500);
  }
});
