import type { ByteSource } from '@/features/audio/byte-source';

export interface OpenRecording extends ByteSource {
  close(): void;
}

/** Everything the app keeps on the device: recordings in one folder, records in another. */
export interface DeviceFiles {
  readRecord(name: string): Promise<string | null>;
  /** Replaces the record in one step, so a crash leaves the old or the new one, never half. */
  writeRecord(name: string, content: string): Promise<void>;
  deleteRecord(name: string): Promise<void>;
  listRecords(): Promise<string[]>;

  listRecordings(): Promise<string[]>;
  openRecording(name: string): Promise<OpenRecording>;
  importRecording(uri: string, name: string): Promise<void>;
  deleteRecording(name: string): Promise<void>;

  /** Writes a temporary file for sharing or playing and returns its address. */
  writeShareable(name: string, content: Uint8Array<ArrayBuffer>): Promise<string>;
  readTemporary(uri: string): Promise<Uint8Array<ArrayBuffer>>;
  readAsset(uri: string): Promise<string>;
  freeBytes(): number;
}

export class MissingRecordingError extends Error {
  constructor(name: string) {
    super(`Recording ${name} is missing`);
    this.name = 'MissingRecordingError';
  }
}
