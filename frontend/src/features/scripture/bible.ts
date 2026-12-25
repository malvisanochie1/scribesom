import type { ScriptureReference } from './reference';

const MAX_QUOTED_VERSES = 6;

export type VerseLookup =
  | { found: true; text: string; isShortened: boolean }
  | { found: false; reason: 'chapter' | 'verse'; count: number };

export interface Bible {
  lookUp(reference: ScriptureReference): VerseLookup;
}

/** Each chapter starts with "@book chapter"; every following line is a verse. */
export function readBible(source: string): Bible {
  const chapters = new Map<string, string[]>();
  const chapterCounts = new Map<number, number>();
  let verses: string[] = [];
  for (const line of source.split('\n')) {
    if (line.startsWith('@')) {
      const [bookNumber, chapter] = line.slice(1).split(' ').map(Number);
      verses = [];
      chapters.set(`${bookNumber}:${chapter}`, verses);
      chapterCounts.set(bookNumber, chapter);
    } else if (line) {
      verses.push(line);
    }
  }

  return {
    lookUp({ bookNumber, chapter, firstVerse, lastVerse }) {
      const chapterVerses = chapters.get(`${bookNumber}:${chapter}`);
      if (!chapterVerses) {
        return { found: false, reason: 'chapter', count: chapterCounts.get(bookNumber) ?? 0 };
      }
      if (firstVerse === undefined) return { found: true, text: '', isShortened: true };
      const end = lastVerse ?? firstVerse;
      if (firstVerse < 1 || end < firstVerse || end > chapterVerses.length) {
        return { found: false, reason: 'verse', count: chapterVerses.length };
      }
      const isShortened = end - firstVerse + 1 > MAX_QUOTED_VERSES;
      const quoted = chapterVerses.slice(
        firstVerse - 1,
        isShortened ? firstVerse - 1 + MAX_QUOTED_VERSES : end,
      );
      return { found: true, text: quoted.join(' '), isShortened };
    },
  };
}
