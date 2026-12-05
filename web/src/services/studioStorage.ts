import type { PetDraft } from './studioPetDraft.ts';
import type { StudioModState } from '../types/game.ts';

const DATABASE = 'vqsv-studio';
const STORE = 'mods';
const SNAPSHOT = 'current';
const PET_DRAFT = 'pet-draft';
const LEGACY_KEY = 'vqsv_studio_mods_v1';
const imageKey = (id: string) => 'current:image:' + id;

type StoredSnapshot = {
  format: 2;
  state: Omit<StudioModState, 'customAssets'>;
  imageIds: string[];
};

async function withStudioStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, done: (result: T) => void) => void,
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
      let result: T;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error ?? new DOMException('Giao dịch lưu Studio bị hủy.', 'AbortError'));
      try {
        operation(transaction.objectStore(STORE), (value) => { result = value; });
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

export async function readStudioSnapshot(): Promise<StudioModState | string | null> {
  const stored = await withStudioStore<StudioModState | string | undefined>('readonly', (store, done) => {
    const request = store.get(SNAPSHOT);
    request.onsuccess = () => {
      const snapshot = request.result as StoredSnapshot | string | undefined;
      if (!snapshot || typeof snapshot === 'string') {
        done(snapshot);
        return;
      }
      if (snapshot.format !== 2 || !Array.isArray(snapshot.imageIds)) {
        store.transaction.abort();
        return;
      }
      const customAssets: StudioModState['customAssets'] = Object.create(null);
      done({ ...snapshot.state, customAssets });
      for (const id of snapshot.imageIds) {
        const image = store.get(imageKey(id));
        image.onsuccess = () => {
          if (typeof image.result !== 'string') store.transaction.abort();
          else customAssets[id] = image.result;
        };
      }
    };
  });
  return stored ?? localStorage.getItem(LEGACY_KEY);
}

let petDraftQueue = Promise.resolve();

function queuePetDraftOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = petDraftQueue.then(operation);
  petDraftQueue = result.then(() => {}, () => {});
  return result;
}

export function readPetDraft(): Promise<PetDraft | undefined> {
  return queuePetDraftOperation(() => withStudioStore('readonly', (store, done) => {
    const request = store.get(PET_DRAFT);
    request.onsuccess = () => done(request.result);
  }));
}

export async function writePetDraft(draft?: PetDraft): Promise<void> {
  await queuePetDraftOperation(async () => {
    await withStudioStore<void>('readwrite', (store) => {
      if (draft) store.put(draft, PET_DRAFT);
      else store.delete(PET_DRAFT);
    });
  });
}

export async function writeStudioSnapshot({ customAssets, ...state }: StudioModState, clearPetDraft = false): Promise<void> {
  const imageIds = Object.keys(customAssets);
  const snapshot: StoredSnapshot = { format: 2, state, imageIds };
  const write = () => withStudioStore<void>('readwrite', (store) => {
    const request = store.get(SNAPSHOT);
    request.onsuccess = () => {
      const previous = request.result as StoredSnapshot | string | undefined;
      const oldIds = new Set(previous && typeof previous === 'object' && previous.format === 2 ? previous.imageIds : []);
      for (const id of imageIds) {
        const key = imageKey(id);
        if (!oldIds.delete(id)) {
          store.put(customAssets[id], key);
          continue;
        }
        const oldImage = store.get(key);
        oldImage.onsuccess = () => {
          if (oldImage.result !== customAssets[id]) store.put(customAssets[id], key);
        };
      }
      for (const id of oldIds) store.delete(imageKey(id));
      store.put(snapshot, SNAPSHOT);
      if (clearPetDraft) store.delete(PET_DRAFT);
    };
  });
  if (clearPetDraft) await queuePetDraftOperation(write);
  else await write();
}
