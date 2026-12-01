import { readBoard } from '../domain/workspace/schema';
import type { BoardDocument } from '../domain/workspace/document';
let connection: Promise<IDBDatabase> | undefined;
let activeDatabase: IDBDatabase | undefined;
function db() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    const r = indexedDB.open('mieru-soccer-boards', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('boards', { keyPath: 'id' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => {
      if (blocked) {
        r.result.close();
        return;
      }
      activeDatabase = r.result;
      r.result.onversionchange = () => {
        r.result.close();
        activeDatabase = undefined;
        connection = undefined;
      };
      resolve(r.result);
    };
    r.onerror = () => {
      connection = undefined;
      reject(r.error);
    };
    r.onblocked = () => {
      blocked = true;
      connection = undefined;
      reject(new Error('保存領域を開けません'));
    };
  });
  return connection.catch((error) => {
    connection = undefined;
    throw error;
  });
}
export interface StoredBoard {
  document: BoardDocument;
  thumbnail: string;
}
export async function loadLibrary(): Promise<{
  boards: StoredBoard[];
  lastId: string | null;
  skipped: boolean;
}> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(['boards', 'meta'], 'readonly');
    const all = tx.objectStore('boards').getAll(),
      last = tx.objectStore('meta').get('last');
    tx.oncomplete = () => {
      const values: unknown[] = all.result;
      const boards: StoredBoard[] = [];
      for (const v of values) {
        if (typeof v !== 'object' || v === null) continue;
        const row = v as Record<string, unknown>,
          document = readBoard(row.document);
        if (document)
          boards.push({
            document,
            thumbnail:
              typeof row.thumbnail === 'string' &&
              row.thumbnail.startsWith('data:image/png;base64,') &&
              row.thumbnail.length < 2000000
                ? row.thumbnail
                : '',
          });
      }
      resolve({
        boards,
        lastId: typeof last.result === 'string' ? last.result : null,
        skipped: boards.length !== values.length,
      });
    };
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
export function saveBoards(
  boards: StoredBoard[],
  lastId?: string,
): Promise<void> {
  const put = (database: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = database.transaction(['boards', 'meta'], 'readwrite');
      for (const row of boards)
        tx.objectStore('boards').put({ ...row, id: row.document.id });
      if (lastId) tx.objectStore('meta').put(lastId, 'last');
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  // pagehideでも、開いてあるDBの書き込みをイベント内で開始する。
  return activeDatabase ? put(activeDatabase) : db().then(put);
}
export async function removeBoard(id: string): Promise<void> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('boards', 'readwrite');
    tx.objectStore('boards').delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
// 小さな設定（音のオン・オフなど）を、作品と同じ保存領域の meta に置く。
export async function readSetting(key: string): Promise<unknown> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('meta', 'readonly');
    const request = tx.objectStore('meta').get('setting:' + key);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
export async function writeSetting(key: string, value: unknown): Promise<void> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(value, 'setting:' + key);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
