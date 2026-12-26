import type { Bible } from '../scripture/bible';
import { formatReference, parseReference } from '../scripture/reference';
import type { Note, NoteBlock, NoteFlag } from './note.types';

function flagFor(block: NoteBlock, reason: string): NoteFlag {
  return {
    id: `scripture-${block.id}`,
    targetId: block.id,
    kind: 'scripture',
    reason,
    atSeconds: block.atSeconds,
    isResolved: false,
  };
}

/** Looks up every passage in the King James Bible and quotes it under its reference. */
export function checkScripture(
  bible: Bible,
  block: NoteBlock,
): { block: NoteBlock; flag?: NoteFlag } {
  if (!block.reference) return { block };
  const plain: NoteBlock = { ...block, verse: undefined, isVerseShortened: undefined };
  const reference = parseReference(block.reference);
  if (!reference) {
    return {
      block: plain,
      flag: flagFor(block, `"${block.reference}" is not a Bible reference we recognise.`),
    };
  }

  const label = formatReference(reference);
  const lookup = bible.lookUp(reference);
  if (!lookup.found) {
    const chapterLabel = formatReference({
      bookNumber: reference.bookNumber,
      chapter: reference.chapter,
    });
    const reason =
      lookup.reason === 'chapter'
        ? `${chapterLabel} does not exist. That book has ${lookup.count} chapters.`
        : `${label} does not exist. ${chapterLabel} has ${lookup.count} verses.`;
    return { block: { ...plain, reference: label }, flag: flagFor(block, reason) };
  }
  return {
    block: {
      ...plain,
      reference: label,
      ...(lookup.text ? { verse: lookup.text, isVerseShortened: lookup.isShortened } : {}),
    },
  };
}

export function checkScriptures(bible: Bible, note: Note): Note {
  const flags: NoteFlag[] = [];
  const points = note.points.map((point) => ({
    ...point,
    blocks: point.blocks.map((block) => {
      const checked = checkScripture(bible, block);
      if (checked.flag) flags.push(checked.flag);
      return checked.block;
    }),
  }));
  const others = note.flags.filter(({ id }) => !id.startsWith('scripture-'));
  return { ...note, points, flags: [...others, ...flags] };
}
