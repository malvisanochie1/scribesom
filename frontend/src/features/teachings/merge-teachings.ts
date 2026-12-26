import type { TeachingRow } from './teaching-server';
import type { Teaching } from './teaching.types';

const isOnlyHere = ({ status }: Teaching) =>
  status === 'recording' || status === 'waiting' || status === 'sending';

/** Teachings whose note changed on the server since this phone last read it. */
export function findChangedNotes(
  rows: readonly TeachingRow[],
  local: readonly Teaching[],
): string[] {
  const known = new Map(local.map((teaching) => [teaching.id, teaching]));
  return rows
    .filter(({ id, status, version }) => {
      if (status !== 'ready' && status !== 'approved') return false;
      const mine = known.get(id);
      return !mine?.note || mine.version !== version;
    })
    .map(({ id }) => id);
}

/**
 * Brings the phone's list in line with the server's. Work that so far exists only
 * on this phone is never touched: recordings on their way, and unsent edits.
 */
export function mergeTeachings(
  rows: readonly TeachingRow[],
  local: readonly Teaching[],
  notes: ReadonlyMap<string, Teaching['note']>,
): Teaching[] {
  const known = new Map(local.map((teaching) => [teaching.id, teaching]));
  const listed = new Set(rows.map(({ id }) => id));

  const merged = rows
    .filter(({ id, status }) => status !== 'uploading' || known.has(id))
    .map((row): Teaching => {
      const mine = known.get(row.id);
      if (mine && (row.status === 'uploading' || mine.hasUnsentEdit)) return mine;
      return {
        id: row.id,
        title: row.title,
        teacher: row.teacher,
        recordedAt: new Date(row.recorded_at).toISOString(),
        source: row.source,
        audioFile: mine?.audioFile ?? '',
        durationSeconds: row.duration_seconds,
        status: row.status === 'uploading' ? 'waiting' : row.status,
        waitReason: row.wait_reason ?? undefined,
        retryAt: row.retry_at ? Date.parse(row.retry_at) : undefined,
        failure: row.failure ?? undefined,
        progress: row.progress ?? undefined,
        note: notes.get(row.id) ?? mine?.note,
        clips: row.clips,
        version: row.version,
        createdBy: row.created_by ?? undefined,
      };
    });
  const unlisted = local.filter(
    (teaching) =>
      !listed.has(teaching.id) && (teaching.version === undefined || isOnlyHere(teaching)),
  );
  return [...merged, ...unlisted].sort((first, second) =>
    second.recordedAt.localeCompare(first.recordedAt),
  );
}
