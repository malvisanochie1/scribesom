import { AppState } from 'react-native';
import { reportError } from '@/lib/diagnostics';
import { RequestError } from '@/lib/request';
import { useAuth } from '../auth/auth.store';
import { useTeam } from '../team/team.store';
import { findChangedNotes, mergeTeachings } from './merge-teachings';
import { runOutbox } from './outbox';
import {
  createTeaching,
  deleteTeaching,
  fetchNotes,
  fetchTeachings,
  saveNote,
} from './teaching-server';
import type { Teaching } from './teaching.types';
import { findTeaching, useTeachings } from './teachings.store';

const BUSY_INTERVAL_MS = 6_000;
const CALM_INTERVAL_MS = 45_000;

let isSyncing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let isWatching = false;

/** Notes made before the phone knew the server, or changed since, still have to go up. */
function needsSending({ status, note, version, hasUnsentEdit, hasConflict }: Teaching): boolean {
  const isWritten = (status === 'ready' || status === 'approved') && note !== undefined;
  return isWritten && !hasConflict && (version === undefined || hasUnsentEdit === true);
}

async function sendEdit(teaching: Teaching): Promise<void> {
  const { update } = useTeachings.getState();
  const { id, note, title, teacher, status } = teaching;
  try {
    if (teaching.version === undefined) await createTeaching(teaching, []);
    const version = await saveNote(teaching);
    const current = findTeaching(id);
    const isUnchanged =
      current?.note === note &&
      current?.title === title &&
      current?.teacher === teacher &&
      current?.status === status;
    await update(id, { version, hasUnsentEdit: !isUnchanged });
  } catch (error) {
    if (error instanceof RequestError && error.problem === 'conflict') {
      await update(id, { hasConflict: true });
    } else if (error instanceof RequestError && error.problem === 'missing') {
      await update(id, { hasUnsentEdit: false });
    } else {
      throw error;
    }
  }
}

/** Sends this phone's edits, then reads what the rest of the team did. */
export async function syncTeachings(): Promise<void> {
  if (isSyncing || !useAuth.getState().session || !useTeachings.getState().isLoaded) return;
  isSyncing = true;
  try {
    // A removed member's empty list must never be mistaken for deleted teachings.
    if (!(await useTeam.getState().refreshMembership())) return;
    for (const teaching of useTeachings.getState().teachings.filter(needsSending)) {
      await sendEdit(teaching);
    }
    const rows = await fetchTeachings();
    const notes = await fetchNotes(findChangedNotes(rows, useTeachings.getState().teachings));
    await useTeachings.getState().replaceAll((local) => mergeTeachings(rows, local, notes));
  } catch (error) {
    if (!(error instanceof RequestError && error.problem === 'offline')) {
      reportError('sync teachings', error);
    }
  } finally {
    isSyncing = false;
  }
}

function scheduleSync(): void {
  clearTimeout(timer);
  if (!isWatching || AppState.currentState !== 'active') return;
  const isBusy = useTeachings.getState().teachings.some(({ status }) => status === 'preparing');
  timer = setTimeout(
    () => void syncTeachings().finally(scheduleSync),
    isBusy ? BUSY_INTERVAL_MS : CALM_INTERVAL_MS,
  );
}

export async function syncNow(): Promise<void> {
  await syncTeachings();
  scheduleSync();
}

/** Keeps the list fresh while the app is open, and more often while a note is being written. */
export function watchTeachings(): () => void {
  isWatching = true;
  const refresh = () => {
    void runOutbox().then(syncNow);
  };
  refresh();
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
    else clearTimeout(timer);
  });
  return () => {
    isWatching = false;
    clearTimeout(timer);
    subscription.remove();
  };
}

type Edit = Partial<Pick<Teaching, 'title' | 'teacher' | 'note' | 'status'>>;

/** Keeps half-typed words safe on the phone; they go up with the next round. */
export function keepDraft(id: string, changes: Edit): Promise<void> {
  return useTeachings.getState().update(id, { ...changes, hasUnsentEdit: true });
}

/** Saves a finished change on the phone, then offers it to the server at once. */
export async function editTeaching(id: string, changes: Edit): Promise<void> {
  await keepDraft(id, changes);
  void syncNow();
}

/** Deletes a teaching for the whole team. Fails, and changes nothing, without internet. */
export async function removeTeaching(teaching: Teaching): Promise<void> {
  if (teaching.version !== undefined) await deleteTeaching(teaching);
  else if (teaching.clips) await deleteTeaching(teaching).catch(() => {});
  await useTeachings.getState().remove(teaching.id);
}

/** Settles a note that two people changed: keep this phone's version, or take theirs. */
export async function settleConflict(id: string, choice: 'mine' | 'theirs'): Promise<void> {
  const { update } = useTeachings.getState();
  if (choice === 'theirs') {
    await update(id, { hasConflict: false, hasUnsentEdit: false, version: 0 });
  } else {
    const row = (await fetchTeachings()).find((teaching) => teaching.id === id);
    if (row) await update(id, { hasConflict: false, hasUnsentEdit: true, version: row.version });
  }
  await syncNow();
}
