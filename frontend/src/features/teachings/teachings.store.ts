import { create } from 'zustand';
import { reportError } from '@/lib/diagnostics';
import { deleteTeachingFiles, loadTeachings, saveTeaching } from './teaching-files';
import type { Teaching } from './teaching.types';

interface TeachingsState {
  isLoaded: boolean;
  teachings: Teaching[];
  load(): Promise<void>;
  add(teaching: Teaching): Promise<void>;
  update(id: string, changes: Partial<Teaching>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Replaces the whole list after a round with the server, saving only what changed. */
  replaceAll(merge: (teachings: Teaching[]) => Teaching[]): Promise<void>;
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

  async load() {
    try {
      const teachings = (await loadTeachings()).map((teaching) =>
        // Nothing can still be running right after a start, so unfinished work goes back in line.
        teaching.status === 'recording' ||
        teaching.status === 'sending' ||
        (teaching.status === 'preparing' && teaching.version === undefined)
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

  async replaceAll(merge) {
    const before = get().teachings;
    const after = merge(before);
    set({ teachings: after });
    const known = new Map(before.map((teaching) => [teaching.id, teaching]));
    const kept = new Set(after.map(({ id }) => id));
    await Promise.all([
      ...after
        .filter((teaching) => JSON.stringify(known.get(teaching.id)) !== JSON.stringify(teaching))
        .map((teaching) => enqueueWrite(teaching.id, () => saveTeaching(teaching))),
      ...before
        .filter(({ id }) => !kept.has(id))
        .map((teaching) => enqueueWrite(teaching.id, () => deleteTeachingFiles(teaching))),
    ]);
  },
}));

export function findTeaching(id: string): Teaching | undefined {
  return useTeachings.getState().teachings.find((teaching) => teaching.id === id);
}
