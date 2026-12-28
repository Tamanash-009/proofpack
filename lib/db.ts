import type { Project, StoredFile } from './types';

// ProofPack storage: IndexedDB only. No network, no server, no sync.
const DB_NAME = 'proofpack';
const DB_VERSION = 1;
let dbp: Promise<IDBDatabase> | null = null;

export function storageAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

export function openDB(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise<IDBDatabase>((resolve, reject) => {
    if (!storageAvailable()) {
      reject(new Error('This browser blocked IndexedDB. ProofPack keeps your evidence on this device, so it cannot run without it. Private windows and strict site-data blocking usually cause this.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the local database.'));
    req.onblocked = () => reject(new Error('Another ProofPack tab is holding the local database open. Close it and reload.'));
  });
  return dbp;
}

async function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | undefined
): Promise<T | undefined> {
  const db = await openDB();
  return new Promise<T | undefined>((resolve, reject) => {
    let t: IDBTransaction;
    try {
      t = db.transaction(store, mode);
    } catch (err) {
      reject(err as Error);
      return;
    }
    let req: IDBRequest<T> | undefined;
    try {
      req = fn(t.objectStore(store));
    } catch (err) {
      reject(err as Error);
      return;
    }
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error ?? new Error('The local database rejected the write.'));
    t.onabort = () => reject(t.error ?? new Error('The local database write was cancelled.'));
  });
}

export const listProjects = async (): Promise<Project[]> =>
  (await tx<Project[]>('projects', 'readonly', (s) => s.getAll())) ?? [];

export const getProject = (id: string): Promise<Project | undefined> =>
  tx<Project>('projects', 'readonly', (s) => s.get(id));

export const putProject = (p: Project): Promise<IDBValidKey | undefined> =>
  tx<IDBValidKey>('projects', 'readwrite', (s) => s.put(p));

export const deleteProject = (id: string): Promise<undefined> =>
  tx<undefined>('projects', 'readwrite', (s) => s.delete(id));

export const putFile = (rec: StoredFile): Promise<IDBValidKey | undefined> =>
  tx<IDBValidKey>('files', 'readwrite', (s) => s.put(rec));

export const getFile = (id: string): Promise<StoredFile | undefined> =>
  tx<StoredFile>('files', 'readonly', (s) => s.get(id));

export const deleteFile = (id: string): Promise<undefined> =>
  tx<undefined>('files', 'readwrite', (s) => s.delete(id));

export const listFiles = async (): Promise<StoredFile[]> =>
  (await tx<StoredFile[]>('files', 'readonly', (s) => s.getAll())) ?? [];

export async function estimateUsage(): Promise<{ usage: number; quota: number } | null> {
  if (navigator.storage && navigator.storage.estimate) {
    try {
      const { usage, quota } = await navigator.storage.estimate();
      if (typeof usage === 'number' && typeof quota === 'number') return { usage, quota };
      return null;
    } catch {
      return null;
    }
  }
  return null;
}

// Add-only, atomic import across both stores. On quota, collision or other IDB
// errors the transaction aborts; existing records are not replaced.
export async function writeImportedBackup(projects: Project[], files: StoredFile[]): Promise<void> {
  const db = await openDB();
  return new Promise<void>((resolve, reject) => {
    const t = db.transaction(['projects', 'files'], 'readwrite');
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('The backup could not be restored.'));
    t.onabort = () => reject(t.error ?? new Error('The backup restore was cancelled.'));
    try {
      for (const f of files) t.objectStore('files').add(f);
      for (const p of projects) t.objectStore('projects').add(p);
    } catch (err) {
      t.abort();
      reject(err);
    }
  });
}
