import {
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioRecorder,
  type RecordingInput,
} from 'expo-audio';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { reportError } from '@/lib/diagnostics';
import { deviceFiles } from '@/lib/files';
import { runNoteQueue } from '../notes/note-queue';
import { useSettings } from '../settings/settings.store';
import { RECORDING_PREFIX } from '../teachings/teaching-files';
import { useTeachings } from '../teachings/teachings.store';
import { createRecorder } from './create-recorder';
import { RECORDING_EXTENSION, recorderOptions } from './recorder-options';

const STATUS_INTERVAL_MS = 200;
const QUIETEST_DECIBELS = -50;
const MAX_START_ATTEMPTS = 3;
const NEXT_ATTEMPT_DELAY_MS = 1000;
const LEAST_FREE_BYTES = 80 << 20;
export const LEVEL_COUNT = 36;

export type RecordingPhase = 'idle' | 'starting' | 'recording' | 'paused' | 'saving';
export type RecordingProblem = 'permission' | 'storage' | 'microphone';

interface RecordingState {
  phase: RecordingPhase;
  teachingId: string | null;
  seconds: number;
  /** Recent loudness, oldest first, each from 0 to 1. */
  levels: number[];
  inputs: RecordingInput[];
  inputId: string | null;
  problem: RecordingProblem | null;
  start(): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): Promise<string | null>;
  chooseInput(inputId: string): void;
  refreshInputs(): void;
}

const SILENCE = new Array<number>(LEVEL_COUNT).fill(0);

let recorder: AudioRecorder | null = null;
let statusTimer: ReturnType<typeof setInterval> | undefined;
let subscription: { remove(): void } | undefined;

function release(): void {
  clearInterval(statusTimer);
  subscription?.remove();
  subscription = undefined;
  recorder?.release?.();
  recorder = null;
}

function toLevel(decibels: number | undefined): number {
  if (decibels === undefined) return 0;
  return Math.min(1, Math.max(0, 1 - decibels / QUIETEST_DECIBELS));
}

function isCable({ type }: RecordingInput): boolean {
  return /wired|headset|usb|line/i.test(type);
}

/**
 * Owns the microphone for the whole app, so a recording keeps going whichever
 * screen is open and while the phone is locked.
 */
export const useRecording = create<RecordingState>()((set, get) => {
  const watchStatus = () => {
    clearInterval(statusTimer);
    statusTimer = setInterval(() => {
      if (!recorder || get().phase !== 'recording') return;
      const status = recorder.getStatus();
      set(({ levels }) => ({
        seconds: status.durationMillis / 1000,
        levels: [...levels.slice(1), toLevel(status.metering)],
      }));
    }, STATUS_INTERVAL_MS);
  };

  /** Moves a finished recording into the line for its note. */
  const finish = async (address: string | null) => {
    const { teachingId, seconds } = get();
    release();
    set({ phase: 'idle', teachingId: null, seconds: 0, levels: SILENCE });
    if (!teachingId) return;
    try {
      if (Platform.OS === 'web' && address) {
        await deviceFiles.importRecording(address, `${teachingId}${RECORDING_EXTENSION}`);
      }
    } catch (error) {
      reportError('store recording', error);
    }
    await useTeachings.getState().update(teachingId, {
      status: 'waiting',
      waitReason: 'queue',
      durationSeconds: seconds,
    });
    void setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false }).catch(
      (error) => reportError('release microphone', error),
    );
    void runNoteQueue();
  };

  const openMicrophone = async (teachingId: string) => {
    recorder = createRecorder(recorderOptions(teachingId));
    await recorder.prepareToRecordAsync();

    const inputs = recorder.getAvailableInputs();
    const cable = inputs.find(isCable);
    set({ inputs, inputId: cable?.uid ?? null });
    if (cable) get().chooseInput(cable.uid);

    // The recording can also be ended from its notification or by the phone itself.
    subscription = recorder.addListener('recordingStatusUpdate', ({ isFinished, url, error }) => {
      if (error) reportError('recording ended', error);
      const { phase } = get();
      if (isFinished && (phase === 'recording' || phase === 'paused')) void finish(url);
    });
    recorder.record();
  };

  /** Slow phones can take several seconds to hand over the microphone, so one refusal is not final. */
  const openMicrophonePatiently = async (teachingId: string) => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await openMicrophone(teachingId);
        return;
      } catch (error) {
        reportError(`open microphone, attempt ${attempt}`, error);
        release();
        if (attempt === MAX_START_ATTEMPTS) throw error;
        await new Promise((resolve) => setTimeout(resolve, NEXT_ATTEMPT_DELAY_MS));
      }
    }
  };

  return {
    phase: 'idle',
    teachingId: null,
    seconds: 0,
    levels: SILENCE,
    inputs: [],
    inputId: null,
    problem: null,

    async start() {
      if (get().phase !== 'idle') return;
      set({ phase: 'starting', problem: null, seconds: 0, levels: SILENCE });

      const { granted } = await requestRecordingPermissionsAsync().catch(() => ({
        granted: false,
      }));
      if (!granted) {
        set({ phase: 'idle', problem: 'permission' });
        return;
      }
      if (deviceFiles.freeBytes() < LEAST_FREE_BYTES) {
        set({ phase: 'idle', problem: 'storage' });
        return;
      }

      const startedAt = Date.now();
      const teachingId = `${RECORDING_PREFIX}${startedAt}-${Math.random().toString(36).slice(2, 8)}`;
      try {
        if (Platform.OS === 'android') await requestNotificationPermissionsAsync().catch(() => {});
        await setAudioModeAsync({
          allowsRecording: true,
          allowsBackgroundRecording: Platform.OS !== 'web',
          playsInSilentMode: true,
          interruptionMode: 'doNotMix',
        });
        await useTeachings.getState().add({
          id: teachingId,
          title: '',
          teacher: useSettings.getState().usualTeacher,
          recordedAt: new Date(startedAt).toISOString(),
          source: 'microphone',
          audioFile: `${teachingId}${RECORDING_EXTENSION}`,
          durationSeconds: 0,
          status: 'recording',
        });
        set({ teachingId });
        await openMicrophonePatiently(teachingId);
        set({ phase: 'recording' });
        watchStatus();
      } catch (error) {
        reportError('start recording', error);
        release();
        await useTeachings.getState().remove(teachingId);
        set({ phase: 'idle', teachingId: null, problem: 'microphone' });
      }
    },

    pause() {
      if (get().phase !== 'recording') return;
      recorder?.pause();
      set({ phase: 'paused', levels: SILENCE });
    },

    resume() {
      if (get().phase !== 'paused') return;
      try {
        recorder?.record();
        set({ phase: 'recording' });
      } catch (error) {
        reportError('resume recording', error);
        set({ problem: 'microphone' });
      }
    },

    async stop() {
      const { phase, teachingId } = get();
      if (!recorder || (phase !== 'recording' && phase !== 'paused')) return null;
      set({ phase: 'saving', seconds: recorder.getStatus().durationMillis / 1000 });
      try {
        await recorder.stop();
      } catch (error) {
        reportError('stop recording', error);
      }
      await finish(recorder.uri);
      return teachingId;
    },

    chooseInput(inputId) {
      try {
        recorder?.setInput(inputId);
        set({ inputId });
      } catch (error) {
        // Older phones choose the plugged-in cable by themselves and refuse this call.
        reportError('choose microphone', error);
      }
    },

    refreshInputs() {
      if (!recorder) return;
      const inputs = recorder.getAvailableInputs();
      const { inputId } = get();
      set({ inputs, inputId: inputs.some(({ uid }) => uid === inputId) ? inputId : null });
    },
  };
});

export function describeInput(input: RecordingInput | undefined): string {
  if (!input) return 'Phone microphone';
  if (isCable(input)) return 'Sound mixer (cable)';
  if (/bluetooth/i.test(input.type)) return input.name || 'Bluetooth microphone';
  return /built|mic/i.test(input.type) ? 'Phone microphone' : input.name;
}
