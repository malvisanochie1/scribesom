import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readBible } from '@shared/scripture/bible';
import { BOOKS } from '@shared/scripture/books';
import { formatReference, parseReference } from '@shared/scripture/reference';

const bible = readBible(
  readFileSync(new URL('../../shared/scripture/kjv.txt', import.meta.url), 'utf8'),
);
const normalise = (text: string) => {
  const reference = parseReference(text);
  return reference && formatReference(reference);
};

describe('parseReference', () => {
  it.each([
    ['John 3:16', 'John 3:16'],
    ['john 3 verse 16', 'John 3:16'],
    ['1st Corinthians chapter 13 verses 4 to 7', '1 Corinthians 13:4-7'],
    ['First Cor. 13:4–7', '1 Corinthians 13:4-7'],
    ['II Tim 3.16', '2 Timothy 3:16'],
    ['1John 4:8', '1 John 4:8'],
    ['Psalms 23', 'Psalm 23'],
    ['the book of Revelations 1:8', 'Revelation 1:8'],
    ['Song of Songs 2:1', 'Song of Solomon 2:1'],
    ['Jude 3', 'Jude 1:3'],
    ['John 3:16 (KJV)', 'John 3:16'],
  ])('reads %s', (spoken, expected) => expect(normalise(spoken)).toBe(expected));

  it.each(['', 'the third point', 'Hezekiah 3:16', '3:16', 'a'.repeat(5000), '🔥 1:1'])(
    'refuses %s',
    (text) => expect(parseReference(text)).toBeNull(),
  );
});

describe('bible', () => {
  const lookUp = (text: string) => bible.lookUp(parseReference(text)!);

  it('knows every book', () => {
    BOOKS.forEach((_, index) =>
      expect(bible.lookUp({ bookNumber: index + 1, chapter: 1, firstVerse: 1 }).found).toBe(true),
    );
  });

  it('quotes the King James text', () => {
    expect(lookUp('John 11:35')).toMatchObject({ found: true, text: 'Jesus wept.' });
    expect(lookUp('Revelation 22:21')).toMatchObject({ found: true });
  });

  it('catches references that do not exist', () => {
    expect(lookUp('John 13:60')).toEqual({ found: false, reason: 'verse', count: 38 });
    expect(lookUp('Jude 40')).toMatchObject({ found: false, reason: 'verse' });
    expect(lookUp('Romans 17:1')).toEqual({ found: false, reason: 'chapter', count: 16 });
  });
});
