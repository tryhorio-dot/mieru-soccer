import { readSavedFormation } from '../domain/board/formations';
import type { SavedFormation } from '../domain/board/formations';
const databaseName = 'mieru-soccer-formations';
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('formations', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('保存領域を開けません'));
    };
  });
}
async function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('formations', mode);
    const request = action(tx.objectStore('formations'));
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error ?? request.error);
    };
  });
}
export async function loadFormations(): Promise<{
  formations: SavedFormation[];
  skipped: boolean;
}> {
  const values: unknown[] = await transaction('readonly', (store) =>
    store.getAll(),
  );
  const formations = values
    .map(readSavedFormation)
    .filter((value): value is SavedFormation => value !== null);
  return { formations, skipped: formations.length !== values.length };
}
export async function saveFormation(formation: SavedFormation): Promise<void> {
  await transaction('readwrite', (store) => store.put(formation));
}
export async function deleteFormation(id: string): Promise<void> {
  await transaction('readwrite', (store) => store.delete(id));
}
