import { checkScriptures } from '@shared/notes/check-scriptures';
import {
  noteSchema,
  transcriptSegmentSchema,
  type Note,
  type TranscriptSegment,
} from '@shared/notes/note.types';
import type { Bible } from '@shared/scripture/bible';
import type {
  Clip,
  PreparationProgress,
  ServerFailure,
  ServerWaitReason,
} from '@shared/teachings/teaching-row';
import { z } from 'zod';
import { comparingTask } from './check-recording';
import { condenseNextPart, condensingSchema, startCondensing } from './condense';
import { BACKUP_WRITING_MODEL, WRITING_MODELS } from './models';
import {
  buildGeminiRequest,
  describeRefusal,
  parseGeminiReply,
  type AudioPart,
  type GeminiHttpRequest,
  type ServiceClient,
} from './service-client';
import { ServiceError, type ServiceErrorKind } from './service-error';
import { formatTranscript, joinSegments, transcribeClip } from './transcribe';
import { mostUsefulFailure, toServiceError } from './try-in-order';
import { writingTask } from './write-note';
import type { WritingTask } from './writing-task';

const FEWEST_WORDS = 25;
const MAX_ROUNDS = 60;
const ANSWER_TIMEOUT_MS = 205_000;
const ANSWER_CHECK_SECONDS = 10;
const BUSY_WAIT_SECONDS = 120;
const LIMIT_WAIT_SECONDS = 15 * 60;
const SERVICE_WAIT_SECONDS = 30 * 60;

export const jobSchema = z.object({
  teaching_id: z.string(),
  stage: z.enum(['listening', 'writing', 'comparing']),
  transcript: z
    .object({ clipsDone: z.number(), segments: z.array(transcriptSegmentSchema) })
    .nullable(),
  draft: noteSchema.nullable(),
  condensed: condensingSchema.nullable(),
  option: z.number(),
  failures: z.array(
    z.object({ kind: z.custom<ServiceErrorKind>(), retryAfterSeconds: z.number().optional() }),
  ),
  rounds: z.number(),
  request_id: z.number().nullable(),
  request_started_at: z.string().nullable(),
});

export type Job = z.infer<typeof jobSchema>;

export interface JobTeaching {
  id: string;
  title: string;
  teacher: string;
  clips: Clip[];
}

export interface Answer {
  status_code: number | null;
  content: string | null;
  timed_out: boolean | null;
  error_message: string | null;
}

export interface JobStore {
  readClip(teachingId: string, clip: Clip): Promise<AudioPart | null>;
  saveJob(teachingId: string, changes: Partial<Job> & { next_run_at?: string }): Promise<void>;
  saveTeaching(teachingId: string, changes: Record<string, unknown>): Promise<void>;
  finish(teachingId: string, changes: Record<string, unknown>): Promise<void>;
  startRequest(request: GeminiHttpRequest): Promise<number>;
  readAnswer(requestId: number): Promise<Answer | null>;
  reportProblem(place: string, detail: string): Promise<void>;
}

export interface JobContext {
  store: JobStore;
  client: ServiceClient;
  geminiKey: string;
  bible: () => Promise<Bible>;
  now: () => number;
  /** The moment this run must have put its work down, before the host ends it. */
  deadline: number;
}

type Outcome = 'parked' | 'finished';

/**
 * Moves one teaching as far towards its note as the time allows. Every finished
 * step is saved, so a run that ends early costs nothing and the next carries on.
 */
export async function runJob(
  start: Job,
  teaching: JobTeaching,
  context: JobContext,
): Promise<Outcome> {
  const { store, client, now, deadline } = context;
  let job = start;

  const save = async (changes: Partial<Job>, nextRunInSeconds?: number) => {
    job = { ...job, ...changes };
    await store.saveJob(job.teaching_id, {
      ...changes,
      ...(nextRunInSeconds === undefined
        ? {}
        : { next_run_at: new Date(now() + nextRunInSeconds * 1000).toISOString() }),
    });
  };
  const showProgress = (progress: PreparationProgress) =>
    store.saveTeaching(teaching.id, { progress, wait_reason: null, retry_at: null });
  const fail = async (failure: ServerFailure): Promise<Outcome> => {
    await store.finish(teaching.id, { status: 'failed', failure, progress: null });
    return 'finished';
  };
  const waitFor = async (failure: Pick<ServiceError, 'kind' | 'retryAfterSeconds'>) => {
    const isLimit = failure.kind === 'limit';
    const isService = failure.kind === 'key' || failure.kind === 'rejected';
    const reason: ServerWaitReason = isLimit ? 'limit' : isService ? 'service' : 'busy';
    const seconds = isLimit
      ? (failure.retryAfterSeconds ?? LIMIT_WAIT_SECONDS) + 5
      : isService
        ? SERVICE_WAIT_SECONDS
        : BUSY_WAIT_SECONDS;
    if (job.rounds + 1 >= MAX_ROUNDS) return fail('unknown');
    await save({ option: 0, failures: [], rounds: job.rounds + 1 }, seconds);
    await store.saveTeaching(teaching.id, {
      wait_reason: reason,
      retry_at: new Date(now() + seconds * 1000).toISOString(),
    });
    return 'parked' as const;
  };

  /** Asks each writer in turn. Null means the answer is still on its way. */
  const ask = async <T>(task: WritingTask<T>, transcript: string): Promise<T | Outcome> => {
    for (;;) {
      const recordFailure = async (error: unknown) => {
        const failure = toServiceError(error);
        await store.reportProblem(`note ${job.stage}`, failure.message);
        const { kind, retryAfterSeconds } = failure;
        await save({
          request_id: null,
          request_started_at: null,
          option: job.option + 1,
          failures: [
            ...job.failures,
            { kind, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) },
          ],
        });
      };

      if (job.request_id !== null) {
        const answer = await store.readAnswer(job.request_id);
        const age = now() - Date.parse(job.request_started_at ?? '');
        if (!answer && age < ANSWER_TIMEOUT_MS) {
          await save({}, ANSWER_CHECK_SECONDS);
          return 'parked';
        }
        try {
          if (!answer || answer.timed_out) throw new ServiceError('slow', 'gemini', 'no answer');
          const { status_code: status, content } = answer;
          if (status === null) {
            throw new ServiceError('busy', 'gemini', answer.error_message ?? 'no connection');
          }
          if (status < 200 || status >= 300) {
            throw describeRefusal('gemini', status, content ?? '', null);
          }
          return task.parse(parseGeminiReply(content ?? ''), true);
        } catch (error) {
          await recordFailure(error);
        }
      } else if (job.option < WRITING_MODELS.length) {
        const request = buildGeminiRequest(
          context.geminiKey,
          WRITING_MODELS[job.option],
          task.request,
        );
        const requestId = await store.startRequest(request);
        await save(
          { request_id: requestId, request_started_at: new Date(now()).toISOString() },
          ANSWER_CHECK_SECONDS,
        );
        return 'parked';
      } else if (job.option === WRITING_MODELS.length) {
        try {
          let condensed = job.condensed ?? startCondensing(transcript);
          while (!condensed.isDone) {
            if (now() > deadline) {
              await save({}, 1);
              return 'parked';
            }
            condensed = await condenseNextPart(client, condensed);
            await save({ condensed });
          }
          const { instructions, content } = task.backup(condensed.text);
          const reply = await client.chat(BACKUP_WRITING_MODEL, instructions, content);
          return task.parse(reply, condensed.text === transcript);
        } catch (error) {
          await recordFailure(error);
        }
      } else {
        return waitFor(mostUsefulFailure(job.failures));
      }
    }
  };
  const isOutcome = (value: unknown): value is Outcome =>
    value === 'parked' || value === 'finished';

  if (job.stage === 'listening') {
    const { clips } = teaching;
    let segments: TranscriptSegment[] = job.transcript?.segments ?? [];
    for (let index = job.transcript?.clipsDone ?? 0; index < clips.length; index += 1) {
      await showProgress({ stage: 'listening', done: index, total: clips.length });
      if (now() > deadline) {
        await save({}, 1);
        return 'parked';
      }
      const part = await store.readClip(teaching.id, clips[index]);
      if (!part) return fail('missing-audio');
      let heard: TranscriptSegment[];
      try {
        heard = await transcribeClip(client, part);
      } catch (error) {
        const failure = toServiceError(error);
        await store.reportProblem('note listening', failure.message);
        if (failure.kind === 'rejected') return fail('unreadable');
        return waitFor(failure);
      }
      segments = joinSegments(
        segments,
        heard,
        clips[index].startSeconds,
        clips[index + 1]?.startSeconds,
      );
      await save({ transcript: { clipsDone: index + 1, segments } });
    }
    const words = segments.reduce((sum, { text }) => sum + text.split(/\s+/).length, 0);
    if (words < FEWEST_WORDS) return fail('no-speech');
    await save({ stage: 'writing', option: 0, failures: [] });
  }

  const transcript = formatTranscript(job.transcript?.segments ?? []);

  if (job.stage === 'writing') {
    await showProgress({ stage: 'writing' });
    const written = await ask(writingTask(transcript), transcript);
    if (isOutcome(written)) return written;
    await showProgress({ stage: 'scriptures' });
    const draft = checkScriptures(await context.bible(), written.note);
    await store.saveTeaching(teaching.id, {
      ...(teaching.teacher ? {} : { teacher: written.teacher }),
    });
    await save({
      stage: 'comparing',
      draft,
      option: 0,
      failures: [],
      request_id: null,
      request_started_at: null,
    });
  }

  if (!job.draft) return fail('unknown');
  await showProgress({ stage: 'comparing' });
  const note: Note | Outcome = await ask(comparingTask(job.draft, transcript), transcript);
  if (isOutcome(note)) return note;
  await store.finish(teaching.id, {
    status: 'ready',
    note,
    progress: null,
    wait_reason: null,
    retry_at: null,
    title: teaching.title || note.title.slice(0, 300),
  });
  return 'finished';
}
