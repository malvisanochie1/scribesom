import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { reportError } from '@/lib/diagnostics';
import { deviceFiles, MissingRecordingError } from '@/lib/files';
import { RequestError } from '@/lib/request';
import { UnsupportedAudioError } from '../audio/audio.types';
import { openAudio } from '../audio/open-audio';
import { planClips } from '../audio/plan-clips';
import { useAuth } from '../auth/auth.store';
import { createTeaching, restartTeaching, sendClip, submitTeaching } from './teaching-server';
import type { Teaching, TeachingFailure } from './teaching.types';
import { findTeaching, useTeachings } from './teachings.store';

const KEEP_AWAKE_TAG = 'outbox';
const RETRY_SECONDS = 30;

let isRunning = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function nextTeaching(): Teaching | undefined {
  const now = Date.now();
  return [...useTeachings.getState().teachings]
    .reverse()
    .find(({ status, retryAt }) => status === 'waiting' && (retryAt ?? 0) <= now);
}

function describeFailure(error: unknown): TeachingFailure | null {
  if (error instanceof UnsupportedAudioError) return 'unreadable';
  if (error instanceof MissingRecordingError) return 'missing-audio';
  return error instanceof RequestError ? null : 'unknown';
}

/** Sends one recording in parts. Parts that already arrived are not sent again. */
async function send(teaching: Teaching): Promise<void> {
  const { update } = useTeachings.getState();
  const { id, audioFile } = teaching;
  const extension = audioFile.split('.').at(-1) ?? '';
  const recording = await deviceFiles.openRecording(audioFile);
  try {
    const audio = openAudio(recording, extension, teaching.durationSeconds || undefined);
    const clips = teaching.clips ?? planClips(audio);
    await update(id, {
      status: 'sending',
      waitReason: undefined,
      retryAt: undefined,
      clips,
      durationSeconds: audio.durationSeconds || teaching.durationSeconds,
    });
    await createTeaching(findTeaching(id) ?? teaching, clips);
    for (let index = teaching.clipsSent ?? 0; index < clips.length; index += 1) {
      if (!findTeaching(id)) return;
      const { startSeconds, durationSeconds } = clips[index];
      await sendClip(id, clips[index], audio.clip(startSeconds, durationSeconds).bytes);
      await update(id, { clipsSent: index + 1 });
    }
    await submitTeaching(id);
    await update(id, { status: 'preparing', version: 1, clipsSent: undefined });
  } finally {
    recording.close();
  }
}

async function sendSafely(teaching: Teaching): Promise<void> {
  const { update } = useTeachings.getState();
  try {
    await send(teaching);
  } catch (error) {
    reportError(`send ${teaching.id}`, error);
    const failure = describeFailure(error);
    await update(
      teaching.id,
      failure
        ? { status: 'failed', failure }
        : {
            status: 'waiting',
            waitReason:
              error instanceof RequestError && error.problem === 'offline' ? 'offline' : 'queue',
            retryAt: Date.now() + RETRY_SECONDS * 1000,
          },
    );
  }
}

/** Sends waiting recordings one by one, oldest first. Safe to call at any time. */
export async function runOutbox(): Promise<void> {
  if (isRunning || !useTeachings.getState().isLoaded || !useAuth.getState().session) return;
  isRunning = true;
  clearTimeout(timer);
  try {
    let teaching = nextTeaching();
    if (teaching) await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    while (teaching && useAuth.getState().session) {
      await sendSafely(teaching);
      teaching = nextTeaching();
    }
  } finally {
    isRunning = false;
    void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    if (useTeachings.getState().teachings.some(({ status }) => status === 'waiting')) {
      timer = setTimeout(() => void runOutbox(), RETRY_SECONDS * 1000);
    }
  }
}

/** Tries at once instead of waiting: after a tap, or when the internet returns. */
export async function hurryOutbox(): Promise<void> {
  const { teachings, update } = useTeachings.getState();
  await Promise.all(
    teachings
      .filter(({ status, retryAt }) => status === 'waiting' && retryAt)
      .map(({ id }) => update(id, { retryAt: undefined })),
  );
  await runOutbox();
}

/** "Try again" for a teaching that stopped, here or on the server. */
export async function retryTeaching({ id, version }: Teaching): Promise<void> {
  const { update } = useTeachings.getState();
  if (version === undefined) {
    await update(id, { status: 'waiting', waitReason: 'queue', failure: undefined });
    await hurryOutbox();
    return;
  }
  await restartTeaching(id);
  await update(id, {
    status: 'preparing',
    failure: undefined,
    waitReason: undefined,
    retryAt: undefined,
  });
}
