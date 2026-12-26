import type { NoteBlock } from '@shared/notes/note.types';
import { byline, type NoteDocument } from './note-document';

const RIBBON = '#7A1F2E';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

function renderBlock({ text, reference, verse, isVerseShortened }: NoteBlock): string {
  const explanation = text ? `<p>${escapeHtml(text)}</p>` : '';
  if (!reference) return explanation;
  const quote = verse
    ? `<p class="verse">${escapeHtml(verse)}${isVerseShortened ? ' ...' : ''}</p>`
    : '';
  return `<div class="scripture"><p class="reference">${escapeHtml(reference)}</p>${quote}</div>${explanation}`;
}

function section(title: string, items: readonly string[]): string {
  return items.length > 0 ? `<h2>${title}</h2>${items.join('')}` : '';
}

/** The printed teaching note, laid out for A4. */
export function renderNoteHtml(document: NoteDocument): string {
  const { note, churchName } = document;
  const list = (blocks: readonly NoteBlock[]) =>
    blocks.length > 0
      ? [`<ul>${blocks.map(({ text }) => `<li>${escapeHtml(text)}</li>`).join('')}</ul>`]
      : [];
  const points = note.points
    .map(
      ({ heading, blocks }, index) =>
        `<h2><span class="number">${index + 1}</span>${escapeHtml(heading)}</h2>${blocks.map(renderBlock).join('')}`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(note.title)}</title>
<style>
@page { size: A4; margin: 20mm 19mm; }
body { margin: 0; color: #2B2826; font: 11.5pt/1.55 "Noto Serif", Georgia, serif; }
header { border-bottom: 1.5pt solid ${RIBBON}; padding-bottom: 10pt; margin-bottom: 14pt; }
.church { color: ${RIBBON}; font: 600 10.5pt sans-serif; margin: 0 0 6pt; }
h1 { font-size: 22pt; line-height: 1.2; margin: 0 0 6pt; }
.byline { color: #6B625A; font: 10.5pt sans-serif; margin: 0; white-space: pre-wrap; }
.summary { font-size: 12.5pt; font-style: italic; margin: 0 0 6pt; }
h2 { font-size: 14pt; line-height: 1.3; margin: 18pt 0 5pt; break-after: avoid; }
.number { color: ${RIBBON}; margin-right: 7pt; }
p { margin: 0 0 7pt; orphans: 2; widows: 2; }
.scripture { border-left: 2.5pt solid ${RIBBON}; padding: 1pt 0 1pt 10pt; margin: 8pt 0 6pt; break-inside: avoid; }
.reference { color: ${RIBBON}; font: 600 11pt sans-serif; margin: 0 0 2pt; }
.verse { font-style: italic; margin: 0; }
ul { margin: 0; padding-left: 16pt; }
li { margin-bottom: 4pt; }
</style>
</head>
<body>
<header>
${churchName ? `<p class="church">${escapeHtml(churchName)}</p>` : ''}
<h1>${escapeHtml(note.title)}</h1>
<p class="byline">${escapeHtml(byline(document))}</p>
</header>
${note.summary.text ? `<p class="summary">${escapeHtml(note.summary.text)}</p>` : ''}
${points}
${section(
  'Words explained',
  note.words.map(
    ({ word, meaning }) => `<p><strong>${escapeHtml(word)}:</strong> ${escapeHtml(meaning)}</p>`,
  ),
)}
${section('Key lessons', list(note.lessons))}
${section(
  'Questions and answers',
  note.questions.map(
    ({ question, answer }) =>
      `<p><strong>${escapeHtml(question)}</strong><br>${escapeHtml(answer)}</p>`,
  ),
)}
${section('Reminders', list(note.reminders))}
</body>
</html>`;
}
