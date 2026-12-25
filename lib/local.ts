import type { State, Op } from './model';
export type Bundle = { owner: string; state: State; queue: Op[]; synced: string | null };
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('two-focus', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('cache');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function readLocal(): Promise<Bundle | null> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction('cache');
    const r = t.objectStore('cache').get('tracker');
    r.onsuccess = () => resolve(r.result || null);
    r.onerror = () => reject(r.error);
    t.oncomplete = () => d.close();
  });
}
export async function writeLocal(b: Bundle) {
  const d = await db();
  return new Promise<void>((resolve, reject) => {
    const t = d.transaction('cache', 'readwrite');
    t.objectStore('cache').put(b, 'tracker');
    t.oncomplete = () => {
      d.close();
      resolve();
    };
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
