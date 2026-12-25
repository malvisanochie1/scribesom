import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppState } from 'react-native';
import { reportError } from '@/lib/diagnostics';
import { MissingRecordingError } from '@/lib/files';
import { UnsupportedAudioError } from '../audio/audio.types';
import { hasServiceKeys, useSettings } from '../settings/settings.store';
import type { Teaching, TeachingFailure } from '../teachings/teaching.types';
import { useTeachings } from '../teachings/teachings.store';
import { deviceNoteService } from './note-service';
import { NoSpeechError, ServiceError } from './service-error';

const KEEP_AWAKE_TAG = 'note-queue';
const DEFAULT_LIMIT_WAIT_SECONDS = 15 * 60;
const BUSY_WAIT_SECONDS = 2 * 60;
const OFFLINE_WAIT_SECONDS = 30;

let isRunning = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function nextTeaching(): Teaching | undefined {
  const now = Date.now();
  return [...useTeachings.getState().teachings]
    .reverse()
    .find(({ status, retryAt }) => status === 'waiting' && (retryAt ?? 0) <= now);
}

function describeWait(error: ServiceError): Partial<Teaching> {
  const until = (seconds: number) => Date.now() + seconds * 1000;
  switch (error.kind) {
    case 'offline':
      return { waitReason: 'offline', retryAt: until(OFFLINE_WAIT_SECONDS) };
    case 'limit':
      return {
        waitReason: 'limit',
        retryAt: until((error.retryAfterSeconds ?? DEFAULT_LIMIT_WAIT_SECONDS) + 5),
      };
    case 'key':
      return { waitReason: 'key', retryAt: Number.MAX_SAFE_INTEGER };
    default:
      return { waitReason: 'busy', retryAt: until(BUSY_WAIT_SECONDS) };
  }
}

function describeFailure(error: unknown): TeachingFailure {
  if (error instanceof NoSpeechError) return 'no-speech';
  if (error instanceof UnsupportedAudioError) return 'unreadable';
  if (error instanceof MissingRecordingError) return 'missing-audio';
  return 'unknown';
}

function findTeaching(id: string): Teaching | undefined {
  return useTeachings.getState().teachings.find((teaching) => teaching.id === id);
}

async function prepare(teaching: Teaching): Promise<void> {
  const { update, setProgress } = useTeachings.getState();
  const { id } = teaching;
  await update(id, { status: 'preparing', waitReason: undefined, retryAt: undefined });
  try {
    const note = await deviceNoteService.prepare(teaching, {
      onDuration: (durationSeconds) => {
        if (!teaching.durationSeconds) void update(id, { durationSeconds });
      },
      onDraft: async (draft, teacher) => {
        await update(id, { draft, teacher: findTeaching(id)?.teacher || teacher });
      },
      onProgress: (progress) => setProgress(id, progress),
    });
    await update(id, {
      status: 'ready',
      note,
      draft: undefined,
      title: findTeaching(id)?.title || note.title,
    });
  } catch (error) {
    reportError(`prepare ${id}`, error);
    if (error instanceof ServiceError && error.kind !== 'rejected') {
      await update(id, { status: 'waiting', ...describeWait(error) });
    } else {
      await update(id, { status: 'failed', failure: describeFailure(error) });
    }
  } finally {
    setProgress(id, undefined);
  }
}

function scheduleNextRun(): void {
  clearTimeout(timer);
  const waits = useTeachings
    .getState()
    .teachings.filter(({ status }) => status === 'waiting')
    .map(({ retryAt }) => retryAt ?? 0);
  if (waits.length === 0) return;
  const delay = Math.max(1000, Math.min(...waits) - Date.now());
  if (delay < 24 * 3600 * 1000) timer = setTimeout(() => void runNoteQueue(), delay);
}

/** Works through waiting teachings one by one, oldest first. Safe to call at any time. */
export async function runNoteQueue(): Promise<void> {
  const isReady = useTeachings.getState().isLoaded && useSettings.getState().isLoaded;
  if (isRunning || !isReady || !hasServiceKeys(useSettings.getState())) return;
  isRunning = true;
  try {
    let teaching = nextTeaching();
    if (teaching) await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    while (teaching) {
      await prepare(teaching);
      teaching = nextTeaching();
    }
  } finally {
    isRunning = false;
    void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    scheduleNextRun();
  }
}

/** Puts a teaching back at work at once, for "Try again" and after a key is saved. */
export async function retryTeaching(id: string): Promise<void> {
  await useTeachings.getState().update(id, {
    status: 'waiting',
    waitReason: 'queue',
    retryAt: undefined,
    failure: undefined,
  });
  void runNoteQueue();
}

export async function retryAfterKeyChange(): Promise<void> {
  const { teachings, update } = useTeachings.getState();
  await Promise.all(
    teachings
      .filter(({ status, waitReason }) => status === 'waiting' && waitReason === 'key')
      .map(({ id }) => update(id, { waitReason: 'queue', retryAt: undefined })),
  );
  void runNoteQueue();
}

export function watchNoteQueue(): () => void {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void runNoteQueue();
  });
  return () => {
    subscription.remove();
    clearTimeout(timer);
  };
}

export async function retryOfflineTeachings(): Promise<void> {
  const { teachings, update } = useTeachings.getState();
  await Promise.all(
    teachings
      .filter(({ status, waitReason }) => status === 'waiting' && waitReason === 'offline')
      .map(({ id }) => update(id, { retryAt: undefined })),
  );
  void runNoteQueue();
}
