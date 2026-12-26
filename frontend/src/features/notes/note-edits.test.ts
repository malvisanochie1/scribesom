import { describe, expect, it } from 'vitest';
import { readBible } from '@shared/scripture/bible';
import type { Note, NoteFlag } from '@shared/notes/note.types';
import {
  addBlock,
  addToList,
  applySuggestion,
  editField,
  openFlags,
  recheckChangedReferences,
  removeItem,
  tidyNote,
} from './note-edits';

const bible = readBible('@43 13\none\ntwo\nthree');

const flag = (changes: Partial<NoteFlag>): NoteFlag => ({
  id: 'review-1',
  targetId: 'point-1-1',
  kind: 'not-said',
  reason: 'Check',
  isResolved: false,
  ...changes,
});

const note: Note = {
  title: 'Love',
  summary: { id: 'summary', text: 'Short' },
  points: [
    { id: 'point-1', heading: 'One', blocks: [{ id: 'point-1-1', text: 'A', atSeconds: 0 }] },
    {
      id: 'point-2',
      heading: 'Two',
      blocks: [{ id: 'point-2-1', text: 'B', reference: 'John 13:60', atSeconds: 600 }],
    },
  ],
  words: [{ id: 'word-1', word: 'agape', meaning: 'love' }],
  lessons: [{ id: 'lesson-1', text: 'Give' }],
  questions: [{ id: 'question-1', question: 'Why?', answer: 'Because' }],
  reminders: [],
  flags: [flag({}), flag({ id: 'scripture-point-2-1', targetId: 'point-2-1', kind: 'scripture' })],
  isFullyChecked: true,
};

describe('note edits', () => {
  it('edits each kind of line in place', () => {
    expect(editField(note, 'title', 'title', 'New').title).toBe('New');
    expect(editField(note, 'point-1', 'heading', 'New').points[0].heading).toBe('New');
    expect(editField(note, 'point-1-1', 'text', 'New').points[0].blocks[0].text).toBe('New');
    expect(editField(note, 'word-1', 'meaning', 'New').words[0].meaning).toBe('New');
    expect(editField(note, 'question-1', 'answer', 'New').questions[0].answer).toBe('New');
  });

  it('puts a corrected reference in place with its verse and clears the warning', () => {
    const fixed = applySuggestion(
      bible,
      note,
      flag({ targetId: 'point-2-1', kind: 'scripture', suggestion: 'John 13 verse 2' }),
    );
    expect(fixed.points[1].blocks[0]).toMatchObject({ reference: 'John 13:2', verse: 'two' });
    expect(fixed.flags.some(({ id }) => id === 'scripture-point-2-1')).toBe(false);
  });

  it('warns again when an edited reference does not exist', () => {
    const edited = editField(note, 'point-2-1', 'reference', 'John 40:1');
    expect(openFlags(recheckChangedReferences(bible, note, edited))).toHaveLength(2);
    const corrected = editField(note, 'point-2-1', 'reference', 'john 13 verse 3');
    expect(recheckChangedReferences(bible, note, corrected).points[1].blocks[0]).toMatchObject({
      reference: 'John 13:3',
      verse: 'three',
    });
  });

  it('adds a missing part to the point being taught at that time', () => {
    const added = applySuggestion(
      bible,
      note,
      flag({ targetId: 'note', kind: 'missing', suggestion: 'Forgotten', atSeconds: 120 }),
    );
    expect(added.points[0].blocks.at(-1)?.text).toBe('Forgotten');
    expect(openFlags(added)).toHaveLength(1);
  });

  it('adds a missing passage with its verse', () => {
    const added = applySuggestion(
      bible,
      note,
      flag({ targetId: 'note', kind: 'missing', suggestion: 'John 13:1' }),
    );
    expect(added.points[1].blocks.at(-1)).toMatchObject({ reference: 'John 13:1', verse: 'one' });
  });

  it('removes a point together with its warnings', () => {
    const without = removeItem(note, 'point-2');
    expect(without.points).toHaveLength(1);
    expect(without.flags).toHaveLength(1);
  });

  it('drops lines left empty', () => {
    const messy = addToList(addBlock(note, 'point-1'), 'reminders');
    expect(messy.points[0].blocks).toHaveLength(2);
    const tidy = tidyNote({ ...messy, title: '  ' });
    expect(tidy.points[0].blocks).toHaveLength(1);
    expect(tidy.reminders).toHaveLength(0);
    expect(tidy.title).toBe('Untitled teaching');
  });
});
