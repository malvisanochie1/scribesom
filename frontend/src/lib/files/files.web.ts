import { MissingRecordingError, type DeviceFiles } from './files.types';

type Shelf = 'records' | 'recordings';

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('scribesom', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('records');
      request.result.createObjectStore('recordings');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

async function run<T>(
  shelf: Shelf,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const opened = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = opened.transaction(shelf, mode);
    const request = action(transaction.objectStore(shelf));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

const listNames = async (shelf: Shelf) =>
  (await run(shelf, 'readonly', (store) => store.getAllKeys())).map(String);

export const deviceFiles: DeviceFiles = {
  async readRecord(name) {
    const content: unknown = await run('records', 'readonly', (store) => store.get(name));
    return typeof content === 'string' ? content : null;
  },
  async writeRecord(name, content) {
    await run('records', 'readwrite', (store) => store.put(content, name));
  },
  async deleteRecord(name) {
    await run('records', 'readwrite', (store) => store.delete(name));
  },
  listRecords: () => listNames('records'),

  listRecordings: () => listNames('recordings'),
  async openRecording(name) {
    const blob: unknown = await run('recordings', 'readonly', (store) => store.get(name));
    if (!(blob instanceof Blob)) throw new MissingRecordingError(name);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return {
      size: bytes.length,
      read: (offset, length) => bytes.subarray(offset, offset + length),
      close: () => {},
    };
  },
  async importRecording(uri, name) {
    const blob = await (await fetch(uri)).blob();
    await run('recordings', 'readwrite', (store) => store.put(blob, name));
  },
  async deleteRecording(name) {
    await run('recordings', 'readwrite', (store) => store.delete(name));
  },

  async writeShareable(_name, content) {
    return URL.createObjectURL(new Blob([content]));
  },
  readTemporary: async (uri) => new Uint8Array(await (await fetch(uri)).arrayBuffer()),
  readAsset: async (uri) => (await fetch(uri)).text(),
  freeBytes: () => Number.POSITIVE_INFINITY,
};
