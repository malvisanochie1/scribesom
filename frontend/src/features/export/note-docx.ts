import { strToU8, zipSync } from 'fflate';
import type { NoteBlock } from '@shared/notes/note.types';
import { byline, type NoteDocument } from './note-document';

const RIBBON = '7A1F2E';
const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function escapeXml(text: string): string {
  return (
    text
      // Control characters are not allowed in XML and would stop Word opening the file.
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  );
}

interface Run {
  text: string;
  isBold?: boolean;
  color?: string;
}

function run({ text, isBold, color }: Run): string {
  const style = `${isBold ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}`;
  const lines = escapeXml(text)
    .split('\n')
    .map((line) => `<w:t xml:space="preserve">${line}</w:t>`)
    .join('<w:br/>');
  return `<w:r>${style ? `<w:rPr>${style}</w:rPr>` : ''}${lines}</w:r>`;
}

function paragraph(style: string, ...runs: Run[]): string {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${runs.map(run).join('')}</w:p>`;
}

function renderBlock({ text, reference, verse, isVerseShortened }: NoteBlock): string {
  return [
    reference ? paragraph('Reference', { text: reference }) : '',
    reference && verse
      ? paragraph('Verse', { text: `${verse}${isVerseShortened ? ' ...' : ''}` })
      : '',
    text ? paragraph('Normal', { text }) : '',
  ].join('');
}

function section(title: string, items: readonly string[]): string {
  return items.length > 0 ? paragraph('Heading1', { text: title }) + items.join('') : '';
}

function renderBody(document: NoteDocument): string {
  const { note, churchName } = document;
  const bullets = (blocks: readonly NoteBlock[]) =>
    blocks.map(({ text }) => paragraph('ListBullet', { text }));
  return [
    churchName ? paragraph('Church', { text: churchName }) : '',
    paragraph('Title', { text: note.title }),
    paragraph('Byline', { text: byline(document) }),
    note.summary.text ? paragraph('Summary', { text: note.summary.text }) : '',
    ...note.points.flatMap(({ heading, blocks }, index) => [
      paragraph('Heading1', { text: `${index + 1}  `, color: RIBBON }, { text: heading }),
      ...blocks.map(renderBlock),
    ]),
    section(
      'Words explained',
      note.words.map(({ word, meaning }) =>
        paragraph('Normal', { text: `${word}: `, isBold: true }, { text: meaning }),
      ),
    ),
    section('Key lessons', bullets(note.lessons)),
    section(
      'Questions and answers',
      note.questions.flatMap(({ question, answer }) => [
        paragraph('Question', { text: question }),
        paragraph('Normal', { text: answer }),
      ]),
    ),
    section('Reminders', bullets(note.reminders)),
  ].join('');
}

const style = (
  id: string,
  name: string,
  paragraphStyle: string,
  textStyle: string,
  base = '<w:basedOn w:val="Normal"/>',
) =>
  `<w:style w:type="paragraph"${id === 'Normal' ? ' w:default="1"' : ''} w:styleId="${id}"><w:name w:val="${name}"/>${base}<w:qFormat/><w:pPr>${paragraphStyle}</w:pPr><w:rPr>${textStyle}</w:rPr></w:style>`;

const ribbonEdge = `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="${RIBBON}"/></w:pBdr>`;
const colour = (value: string) => `<w:color w:val="${value}"/>`;
const size = (halfPoints: number) => `<w:sz w:val="${halfPoints}"/>`;

const STYLES = `${XML_HEAD}<w:styles xmlns:w="${WORD_NAMESPACE}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/>${colour('2B2826')}${size(23)}<w:lang w:val="en-GB"/></w:rPr></w:rPrDefault></w:docDefaults>${[
  style('Normal', 'Normal', '<w:spacing w:after="140" w:line="300" w:lineRule="auto"/>', '', ''),
  style('Church', 'Church', '<w:spacing w:after="80"/>', `<w:b/>${colour(RIBBON)}${size(21)}`),
  style(
    'Title',
    'Title',
    '<w:spacing w:after="80" w:line="240" w:lineRule="auto"/>',
    `<w:b/>${size(44)}`,
  ),
  style(
    'Byline',
    'Byline',
    `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="8" w:color="${RIBBON}"/></w:pBdr><w:spacing w:after="240"/>`,
    `${colour('6B625A')}${size(21)}`,
  ),
  style('Summary', 'Summary', '<w:spacing w:after="160"/>', `<w:i/>${size(25)}`),
  style(
    'Heading1',
    'heading 1',
    '<w:keepNext/><w:spacing w:before="320" w:after="100"/><w:outlineLvl w:val="0"/>',
    `<w:b/>${size(28)}`,
  ),
  style(
    'Reference',
    'Reference',
    `<w:keepNext/>${ribbonEdge}<w:spacing w:before="120" w:after="0"/><w:ind w:left="240"/>`,
    `<w:b/>${colour(RIBBON)}${size(22)}`,
  ),
  style(
    'Verse',
    'Verse',
    `<w:keepNext/>${ribbonEdge}<w:spacing w:after="120"/><w:ind w:left="240"/>`,
    '<w:i/>',
  ),
  style('Question', 'Question', '<w:keepNext/><w:spacing w:after="40"/>', '<w:b/>'),
  style(
    'ListBullet',
    'List Bullet',
    '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="80"/>',
    '',
  ),
].join('')}</w:styles>`;

const NUMBERING = `${XML_HEAD}<w:numbering xmlns:w="${WORD_NAMESPACE}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="&#8226;"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="400" w:hanging="260"/></w:pPr><w:rPr>${colour(RIBBON)}</w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

const CONTENT_TYPES = `${XML_HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${WORD_TYPE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${WORD_TYPE}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${WORD_TYPE}.numbering+xml"/></Types>`;

const relationships = (...items: [type: string, target: string][]) =>
  `${XML_HEAD}<Relationships xmlns="${PACKAGE}/relationships">${items
    .map(
      ([type, target], index) =>
        `<Relationship Id="rId${index + 1}" Type="${OFFICE}/${type}" Target="${target}"/>`,
    )
    .join('')}</Relationships>`;

/** Builds a Word file with real headings and lists, so the note stays easy to edit. */
export function renderNoteDocx(document: NoteDocument): Uint8Array<ArrayBuffer> {
  const content = `${XML_HEAD}<w:document xmlns:w="${WORD_NAMESPACE}"><w:body>${renderBody(document)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1077" w:bottom="1134" w:left="1077" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return new Uint8Array(
    zipSync({
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      '_rels/.rels': strToU8(relationships(['officeDocument', 'word/document.xml'])),
      'word/document.xml': strToU8(content),
      'word/_rels/document.xml.rels': strToU8(
        relationships(['styles', 'styles.xml'], ['numbering', 'numbering.xml']),
      ),
      'word/styles.xml': strToU8(STYLES),
      'word/numbering.xml': strToU8(NUMBERING),
    }),
  );
}
