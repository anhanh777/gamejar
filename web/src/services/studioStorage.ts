const DATABASE = 'vqsv-studio';
const STORE = 'mods';
const SNAPSHOT = 'current';
const LEGACY_KEY = 'vqsv_studio_mods_v1';

async function withStudioStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    db.close();
  }
}

export async function readStudioSnapshot(): Promise<string | null> {
  const stored = await withStudioStore('readonly', (store) => store.get(SNAPSHOT));
  return stored ?? localStorage.getItem(LEGACY_KEY);
}

export async function writeStudioSnapshot(raw: string): Promise<void> {
  await withStudioStore('readwrite', (store) => store.put(raw, SNAPSHOT));
}
