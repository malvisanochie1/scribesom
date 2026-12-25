import { create } from 'zustand';
import { reportError } from '@/lib/diagnostics';
import type { PreparationProgress } from '../notes/prepare-note';
import { deleteTeachingFiles, loadTeachings, saveTeaching } from './teaching-files';
import type { Teaching } from './teaching.types';

interface TeachingsState {
  isLoaded: boolean;
  teachings: Teaching[];
  progress: Record<string, PreparationProgress | undefined>;
  load(): Promise<void>;
  add(teaching: Teaching): Promise<void>;
  update(id: string, changes: Partial<Teaching>): Promise<void>;
  remove(id: string): Promise<void>;
  setProgress(id: string, progress: PreparationProgress | undefined): void;
}

const writes = new Map<string, Promise<void>>();

/** Saves one teaching at a time, in order, so a slow write never lands on a newer one. */
function enqueueWrite(id: string, write: () => Promise<void>): Promise<void> {
  const next = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(write);
  writes.set(id, next);
  return next;
}

export const useTeachings = create<TeachingsState>()((set, get) => ({
  isLoaded: false,
  teachings: [],
  progress: {},

  async load() {
    try {
      const teachings = (await loadTeachings()).map((teaching) =>
        // Nothing can still be running right after a start, so unfinished work goes back in line.
        teaching.status === 'recording' || teaching.status === 'preparing'
          ? { ...teaching, status: 'waiting' as const, waitReason: 'queue' as const }
          : teaching,
      );
      set({ teachings });
      await Promise.all(
        teachings.map((teaching) => enqueueWrite(teaching.id, () => saveTeaching(teaching))),
      );
    } catch (error) {
      reportError('load teachings', error);
    } finally {
      set({ isLoaded: true });
    }
  },

  async add(teaching) {
    set(({ teachings }) => ({ teachings: [teaching, ...teachings] }));
    await enqueueWrite(teaching.id, () => saveTeaching(teaching));
  },

  async update(id, changes) {
    const current = get().teachings.find((teaching) => teaching.id === id);
    if (!current) return;
    const updated = { ...current, ...changes };
    set(({ teachings }) => ({
      teachings: teachings.map((teaching) => (teaching.id === id ? updated : teaching)),
    }));
    await enqueueWrite(id, () => saveTeaching(updated));
  },

  async remove(id) {
    const teaching = get().teachings.find((candidate) => candidate.id === id);
    if (!teaching) return;
    set(({ teachings }) => ({ teachings: teachings.filter((candidate) => candidate.id !== id) }));
    await enqueueWrite(id, () => deleteTeachingFiles(teaching));
  },

  setProgress(id, progress) {
    set((state) => ({ progress: { ...state.progress, [id]: progress } }));
  },
}));
