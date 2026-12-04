import type { PetDraft } from './studioPetDraft.ts';

const DATABASE = 'vqsv-studio';
const STORE = 'mods';
const SNAPSHOT = 'current';
const PET_DRAFT = 'pet-draft';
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

let petDraftQueue = Promise.resolve();

function queuePetDraftOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = petDraftQueue.then(operation);
  petDraftQueue = result.then(() => {}, () => {});
  return result;
}

export function readPetDraft(): Promise<PetDraft | undefined> {
  return queuePetDraftOperation(() => withStudioStore('readonly', (store) => store.get(PET_DRAFT)));
}

export async function writePetDraft(draft?: PetDraft): Promise<void> {
  await queuePetDraftOperation(async () => {
    if (draft) await withStudioStore('readwrite', (store) => store.put(draft, PET_DRAFT));
    else await withStudioStore('readwrite', (store) => store.delete(PET_DRAFT));
  });
}

export async function writeStudioSnapshot(raw: string, clearPetDraft = false): Promise<void> {
  const write = () => withStudioStore('readwrite', (store) => {
    const request = store.put(raw, SNAPSHOT);
    if (clearPetDraft) store.delete(PET_DRAFT);
    return request;
  });
  if (clearPetDraft) await queuePetDraftOperation(write);
  else await write();
}
