import { Directory, File, Paths } from 'expo-file-system';
import { MissingRecordingError, type DeviceFiles } from './files.types';

/** The recorder always writes to this folder inside the app's documents. */
const recordings = new Directory(Paths.document, 'Audio');
const records = new Directory(Paths.document, 'Teachings');
const shareables = new Directory(Paths.cache, 'Share');
const UNFINISHED = '.part';

function ensure(directory: Directory): Directory {
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

function fileNames(directory: Directory): string[] {
  return ensure(directory)
    .list()
    .filter((entry): entry is File => entry instanceof File)
    .map((file) => file.name);
}

function removeIfPresent(file: File): void {
  if (file.exists) file.delete();
}

export const deviceFiles: DeviceFiles = {
  async readRecord(name) {
    const file = new File(ensure(records), name);
    return file.exists ? file.text() : null;
  },

  async writeRecord(name, content) {
    const unfinished = new File(ensure(records), `${name}${UNFINISHED}`);
    removeIfPresent(unfinished);
    unfinished.create();
    await unfinished.write(content);
    await unfinished.move(new File(records, name), { overwrite: true });
  },

  async deleteRecord(name) {
    removeIfPresent(new File(ensure(records), name));
  },

  async listRecords() {
    return fileNames(records).filter((name) => !name.endsWith(UNFINISHED));
  },

  async listRecordings() {
    return fileNames(recordings);
  },

  async openRecording(name) {
    const file = new File(ensure(recordings), name);
    if (!file.exists) throw new MissingRecordingError(name);
    const handle = file.open();
    const size = handle.size ?? 0;
    return {
      size,
      read(offset, length) {
        const available = Math.min(length, size - offset);
        if (available <= 0) return new Uint8Array(0);
        handle.offset = offset;
        return handle.readBytesSync(available);
      },
      close: () => handle.close(),
    };
  },

  async importRecording(uri, name) {
    const picked = new File(uri);
    await picked.move(new File(ensure(recordings), name), { overwrite: true });
  },

  async deleteRecording(name) {
    removeIfPresent(new File(ensure(recordings), name));
  },

  async writeShareable(name, content) {
    const file = new File(ensure(shareables), name);
    removeIfPresent(file);
    file.create();
    await file.write(content);
    return file.uri;
  },

  readTemporary: (uri) => new File(uri).bytes(),
  readAsset: (uri) => new File(uri).text(),

  freeBytes: () => Paths.availableDiskSpace,
};
