import type { Note } from '@shared/notes/note.types';
import { describe, expect, it } from 'vitest';
import { findChangedNotes, mergeTeachings } from './merge-teachings';
import type { TeachingRow } from './teaching-server';
import type { Teaching } from './teaching.types';

const note = (title: string): Note => ({
  title,
  summary: { id: 'summary', text: '' },
  points: [],
  words: [],
  lessons: [],
  questions: [],
  reminders: [],
  flags: [],
  isFullyChecked: true,
});

const row = (id: string, changes: Partial<TeachingRow> = {}): TeachingRow => ({
  id,
  title: 'From server',
  teacher: '',
  recorded_at: '2026-12-26T06:00:00+00:00',
  source: 'microphone',
  duration_seconds: 60,
  clips: [],
  status: 'ready',
  progress: null,
  wait_reason: null,
  retry_at: null,
  failure: null,
  version: 2,
  created_by: 'user',
  ...changes,
});

const mine = (id: string, changes: Partial<Teaching> = {}): Teaching => ({
  id,
  title: 'From phone',
  teacher: '',
  recordedAt: '2026-12-26T06:00:00.000Z',
  source: 'microphone',
  audioFile: `${id}.aac`,
  durationSeconds: 60,
  status: 'ready',
  ...changes,
});

describe('mergeTeachings', () => {
  it('adds a colleague’s teaching and keeps the phone’s own recording', () => {
    const merged = mergeTeachings(
      [row('a'), row('b')],
      [mine('a', { version: 1 })],
      new Map([['b', note('B')]]),
    );
    expect(merged.map(({ id, audioFile }) => [id, audioFile])).toEqual([
      ['a', 'a.aac'],
      ['b', ''],
    ]);
    expect(merged[1].note?.title).toBe('B');
  });

  it('never loses a recording that is still on its way', () => {
    const local = [
      mine('rec', { status: 'recording' }),
      mine('wait', { status: 'waiting' }),
      mine('send', { status: 'sending', clipsSent: 3 }),
      mine('bad', { status: 'failed', failure: 'unreadable' }),
    ];
    expect(mergeTeachings([], local, new Map())).toHaveLength(4);
    const [sending] = mergeTeachings([row('send', { status: 'uploading' })], [local[2]], new Map());
    expect(sending).toEqual(local[2]);
  });

  it('keeps an edit that has not been sent yet', () => {
    const edited = mine('a', { version: 1, hasUnsentEdit: true, note: note('Mine') });
    expect(mergeTeachings([row('a')], [edited], new Map([['a', note('Theirs')]]))[0]).toEqual(
      edited,
    );
  });

  it('drops what was deleted on the server and hides unfinished uploads of others', () => {
    expect(mergeTeachings([], [mine('a', { version: 3 })], new Map())).toEqual([]);
    expect(mergeTeachings([row('x', { status: 'uploading' })], [], new Map())).toEqual([]);
  });

  it('asks only for notes that changed', () => {
    const rows = [row('same'), row('newer'), row('new'), row('busy', { status: 'preparing' })];
    const local = [
      mine('same', { version: 2, note: note('') }),
      mine('newer', { version: 1, note: note('') }),
    ];
    expect(findChangedNotes(rows, local)).toEqual(['newer', 'new']);
  });
});
