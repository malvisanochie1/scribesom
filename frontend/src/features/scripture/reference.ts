import { BOOKS } from './books';

export interface ScriptureReference {
  bookNumber: number;
  chapter: number;
  firstVerse?: number;
  lastVerse?: number;
}

const ORDINALS: Record<string, string> = {
  first: '1',
  '1st': '1',
  i: '1',
  one: '1',
  second: '2',
  '2nd': '2',
  ii: '2',
  two: '2',
  third: '3',
  '3rd': '3',
  iii: '3',
  three: '3',
};

const BOOK_NUMBERS = new Map<string, number>(
  BOOKS.flatMap(({ name, aliases }, index) =>
    [name, ...aliases].map((label): [string, number] => [label.toLowerCase(), index + 1]),
  ),
);

/** Books with a single chapter are quoted by verse alone, as in "Jude 3". */
const SINGLE_CHAPTER_BOOKS = new Set(
  ['Obadiah', 'Philemon', '2 John', '3 John', 'Jude'].map((name) =>
    BOOK_NUMBERS.get(name.toLowerCase()),
  ),
);

function findBook(label: string): number | undefined {
  const words = label
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/^(?:the )?(?:book|gospel|letter|epistle) (?:of|to|according to) (?:the )?/, '')
    .replace(/^([123])(?=[a-z])(?!st|nd|rd)/, '$1 ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length > 1 && words[0] in ORDINALS) words[0] = ORDINALS[words[0]];
  return BOOK_NUMBERS.get(words.join(' '));
}

/** Understands "John 3:16-18", "1st Cor. 13 verse 4" and "Psalm 23". */
export function parseReference(text: string): ScriptureReference | null {
  const match = text
    .trim()
    .slice(0, 80)
    .replace(/[–—]/g, '-')
    .match(
      /^(.*?[a-z.])\s*(?:chapter\s*)?(\d{1,3})(?:\s*(?::|\.|,?\s*verses?|,?\s*vv?\.?)\s*(\d{1,3})\s*[a-c]?(?:\s*(?:-|to|and|,)\s*(\d{1,3}))?)?[^\d]*$/i,
    );
  if (!match) return null;
  const bookNumber = findBook(match[1]);
  if (!bookNumber) return null;

  const [chapter, firstVerse, lastVerse] = [match[2], match[3], match[4]].map((value) =>
    value === undefined ? undefined : Number(value),
  );
  if (chapter === undefined) return null;
  if (firstVerse === undefined && SINGLE_CHAPTER_BOOKS.has(bookNumber) && chapter > 1) {
    return { bookNumber, chapter: 1, firstVerse: chapter, lastVerse: chapter };
  }
  return { bookNumber, chapter, firstVerse, lastVerse: lastVerse ?? firstVerse };
}

export function formatReference(reference: ScriptureReference): string {
  const { bookNumber, chapter, firstVerse, lastVerse } = reference;
  const bookName = BOOKS[bookNumber - 1].name;
  const label = `${bookName === 'Psalms' ? 'Psalm' : bookName} ${chapter}`;
  if (firstVerse === undefined) return label;
  return lastVerse === undefined || lastVerse === firstVerse
    ? `${label}:${firstVerse}`
    : `${label}:${firstVerse}-${lastVerse}`;
}
