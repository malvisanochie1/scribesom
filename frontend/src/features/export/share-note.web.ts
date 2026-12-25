import { documentName, type NoteDocument } from './note-document';
import { renderNoteDocx } from './note-docx';
import { renderNoteHtml } from './note-html';

export type DocumentFormat = 'pdf' | 'docx';

function printPage(html: string): void {
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.append(frame);
}

/** In a browser, Word files download and PDFs go through the print window. */
export async function shareNote(note: NoteDocument, format: DocumentFormat): Promise<void> {
  if (format === 'pdf') {
    printPage(renderNoteHtml(note));
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([renderNoteDocx(note)]));
  link.download = documentName(note, format);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
