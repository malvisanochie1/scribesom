import type { Bible } from '@shared/scripture/bible';
import { parseReference } from '@shared/scripture/reference';
import { checkScripture } from '@shared/notes/check-scriptures';
import type { Note, NoteBlock, NoteFlag } from '@shared/notes/note.types';

export type NoteField =
  'text' | 'reference' | 'heading' | 'title' | 'word' | 'meaning' | 'question' | 'answer';

export type NoteList = 'lessons' | 'questions' | 'reminders' | 'words';

const patch = <T extends { id: string }>(items: readonly T[], id: string, changes: Partial<T>) =>
  items.map((item) => (item.id === id ? { ...item, ...changes } : item));

export function editField(note: Note, id: string, field: NoteField, value: string): Note {
  if (field === 'title') return { ...note, title: value };
  const changes = { [field]: value };
  return {
    ...note,
    summary: note.summary.id === id ? { ...note.summary, ...changes } : note.summary,
    points: note.points.map((point) =>
      point.id === id
        ? { ...point, ...changes }
        : { ...point, blocks: patch(point.blocks, id, changes) },
    ),
    words: patch(note.words, id, changes),
    lessons: patch(note.lessons, id, changes),
    questions: patch(note.questions, id, changes),
    reminders: patch(note.reminders, id, changes),
  };
}

export function removeItem(note: Note, id: string): Note {
  const without = <T extends { id: string }>(items: readonly T[]) =>
    items.filter((item) => item.id !== id);
  const points = without(note.points).map((point) => ({ ...point, blocks: without(point.blocks) }));
  const removedPoint = note.points.find((point) => point.id === id);
  const removed = new Set([id, ...(removedPoint?.blocks.map((block) => block.id) ?? [])]);
  return {
    ...note,
    points,
    words: without(note.words),
    lessons: without(note.lessons),
    questions: without(note.questions),
    reminders: without(note.reminders),
    flags: note.flags.filter(({ targetId }) => !removed.has(targetId)),
  };
}

const newId = (kind: string) => `${kind}-new-${Date.now().toString(36)}`;

export function addBlock(note: Note, pointId: string, block: Partial<NoteBlock> = {}): Note {
  return {
    ...note,
    points: note.points.map((point) =>
      point.id === pointId
        ? { ...point, blocks: [...point.blocks, { text: '', ...block, id: newId(pointId) }] }
        : point,
    ),
  };
}

export function addPoint(note: Note): Note {
  const id = newId('point');
  return {
    ...note,
    points: [...note.points, { id, heading: '', blocks: [{ id: `${id}-1`, text: '' }] }],
  };
}

export function addToList(note: Note, list: NoteList): Note {
  const id = newId(list);
  switch (list) {
    case 'words':
      return { ...note, words: [...note.words, { id, word: '', meaning: '' }] };
    case 'questions':
      return { ...note, questions: [...note.questions, { id, question: '', answer: '' }] };
    default:
      return { ...note, [list]: [...note[list], { id, text: '' }] };
  }
}

/** Looks an edited reference up again, replacing the verse and any earlier warning about it. */
export function recheckReference(bible: Bible, note: Note, blockId: string): Note {
  let flag: NoteFlag | undefined;
  const points = note.points.map((point) => ({
    ...point,
    blocks: point.blocks.map((block) => {
      if (block.id !== blockId) return block;
      const cleaned = block.reference?.trim() ? block : { ...block, reference: undefined };
      const checked = checkScripture(bible, cleaned);
      flag = checked.flag;
      return { ...checked.block, verse: checked.block.verse };
    }),
  }));
  const others = note.flags.filter(({ id }) => id !== `scripture-${blockId}`);
  return { ...note, points, flags: flag ? [...others, flag] : others };
}

/** Looks up only the references that changed, so accepted warnings do not come back. */
export function recheckChangedReferences(bible: Bible, before: Note, after: Note): Note {
  const earlier = new Map<string, string | undefined>(
    before.points.flatMap(({ blocks }) =>
      blocks.map(({ id, reference }) => [id, reference] as const),
    ),
  );
  return after.points
    .flatMap(({ blocks }) => blocks)
    .filter(({ id, reference }) => (reference ?? '') !== (earlier.get(id) ?? ''))
    .reduce((note, { id }) => recheckReference(bible, note, id), after);
}

export function resolveFlag(note: Note, flagId: string): Note {
  return { ...note, flags: patch(note.flags, flagId, { isResolved: true }) };
}

function pointAt(note: Note, seconds: number | undefined): string | undefined {
  if (seconds === undefined) return note.points.at(-1)?.id;
  const earlier = note.points.filter(({ blocks }) => (blocks[0]?.atSeconds ?? 0) <= seconds);
  return (earlier.at(-1) ?? note.points[0])?.id;
}

function editedField(note: Note, id: string): NoteField {
  if (id === 'title') return 'title';
  if (note.points.some((point) => point.id === id)) return 'heading';
  if (note.words.some((word) => word.id === id)) return 'meaning';
  if (note.questions.some((question) => question.id === id)) return 'answer';
  return 'text';
}

/** Puts a suggested correction in place and marks the warning as dealt with. */
export function applySuggestion(bible: Bible, note: Note, flag: NoteFlag): Note {
  const { suggestion, targetId, atSeconds } = flag;
  if (!suggestion) return note;
  const resolved = resolveFlag(note, flag.id);
  if (targetId === 'note') {
    const pointId = pointAt(note, atSeconds);
    if (!pointId) return resolved;
    if (!parseReference(suggestion)) {
      return addBlock(resolved, pointId, { text: suggestion, atSeconds });
    }
    const added = addBlock(resolved, pointId, { reference: suggestion, atSeconds });
    return recheckChangedReferences(bible, resolved, added);
  }
  if (flag.kind === 'scripture' && parseReference(suggestion)) {
    return recheckReference(
      bible,
      editField(resolved, targetId, 'reference', suggestion),
      targetId,
    );
  }
  return editField(resolved, targetId, editedField(note, targetId), suggestion);
}

export function openFlags(note: Note): NoteFlag[] {
  return note.flags.filter(({ isResolved }) => !isResolved);
}

/** Drops lines left empty while editing, so they never reach the finished document. */
export function tidyNote(note: Note): Note {
  const isFilled = (...values: (string | undefined)[]) => values.some((value) => value?.trim());
  return {
    ...note,
    title: note.title.trim() || 'Untitled teaching',
    points: note.points
      .map((point) => ({
        ...point,
        blocks: point.blocks.filter(({ text, reference }) => isFilled(text, reference)),
      }))
      .filter(({ heading, blocks }) => isFilled(heading) || blocks.length > 0),
    words: note.words.filter(({ word, meaning }) => isFilled(word, meaning)),
    lessons: note.lessons.filter(({ text }) => isFilled(text)),
    questions: note.questions.filter(({ question, answer }) => isFilled(question, answer)),
    reminders: note.reminders.filter(({ text }) => isFilled(text)),
  };
}
