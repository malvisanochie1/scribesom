import { clipSchema } from '@shared/teachings/teaching-row';
import { z } from 'zod';
import type { Supabase } from '../lib/supabase';

const DAYS_KEPT = 21;
const TEACHINGS_PER_RUN = 50;

const rowsSchema = z.array(z.object({ id: z.string(), clips: z.array(clipSchema) }));

/** Removes the audio of teachings that were finished, or abandoned, weeks ago. */
export async function tidyRecordings(supabase: Supabase, now: number): Promise<number> {
  const before = new Date(now - DAYS_KEPT * 24 * 3600 * 1000).toISOString();
  const rows = rowsSchema.parse(
    await supabase.call(
      `/rest/v1/teachings?select=id,clips&clips=neq.[]&status=neq.preparing` +
        `&updated_at=lt.${before}&order=updated_at&limit=${TEACHINGS_PER_RUN}`,
    ),
  );
  for (const { id, clips } of rows) {
    await supabase.call('/storage/v1/object/recordings', {
      method: 'DELETE',
      body: { prefixes: clips.map(({ name }) => `${id}/${name}`) },
    });
    await supabase.call(`/rest/v1/teachings?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { clips: [], has_audio: false },
      prefer: 'return=minimal',
    });
  }
  return rows.length;
}
