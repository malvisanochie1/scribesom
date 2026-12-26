import { formatDay } from '@/lib/format';
import type { Note } from '@shared/notes/note.types';

export interface NoteDocument {
  note: Note;
  teacher: string;
  churchName: string;
  recordedAt: string;
}

export function byline({ teacher, recordedAt }: NoteDocument): string {
  return [teacher, formatDay(recordedAt)].filter(Boolean).join('  |  ');
}

/** A file name every phone, computer and chat app accepts. */
export function documentName({ note, recordedAt }: NoteDocument, extension: string): string {
  const title = note.title
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${title || 'Teaching note'} ${recordedAt.slice(0, 10)}.${extension}`;
}
