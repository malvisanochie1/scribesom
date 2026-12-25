import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { deviceFiles } from '@/lib/files';
import { documentName, type NoteDocument } from './note-document';
import { renderNoteDocx } from './note-docx';
import { renderNoteHtml } from './note-html';

export type DocumentFormat = 'pdf' | 'docx';

const DOCUMENT_TYPES: Record<DocumentFormat, { mimeType: string; UTI: string }> = {
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' },
  docx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    UTI: 'org.openxmlformats.wordprocessingml.document',
  },
};

/** Builds the document and opens the phone's share sheet: Drive, WhatsApp, email or files. */
export async function shareNote(document: NoteDocument, format: DocumentFormat): Promise<void> {
  const name = documentName(document, format);
  let bytes: Uint8Array<ArrayBuffer>;
  if (format === 'docx') {
    bytes = renderNoteDocx(document);
  } else {
    const { uri } = await Print.printToFileAsync({ html: renderNoteHtml(document) });
    bytes = await deviceFiles.readTemporary(uri);
  }
  const address = await deviceFiles.writeShareable(name, bytes);
  await Sharing.shareAsync(address, { ...DOCUMENT_TYPES[format], dialogTitle: name });
}
