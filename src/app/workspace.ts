import { loadFormations, saveFormation } from '../storage/formations';
import type { BoardDocument } from '../domain/workspace/document';
import { boardContent, boardSnapshot } from '../domain/workspace/document';
import { loadLibrary, saveBoards, removeBoard } from '../storage/boards';
import type { StoredBoard } from '../storage/boards';
import { thumbnail } from '../export/png';
import { maxFileBytes, parseBoards } from '../domain/workspace/schema';
import { readShareHash } from '../export/files';
import { workspaceJa as t } from '../i18n/workspace-ja';
import type { BoardStore } from '../board/store';
import type { BoardSnapshot } from '../domain/board/model';
export interface WorkspaceState {
  ready: boolean;
  restored: boolean;
  document: BoardDocument;
  boards: StoredBoard[];
  status: 'loading' | 'dirty' | 'saving' | 'saved' | 'error';
  message: string;
}
export class Workspace {
  private state: WorkspaceState;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();
  private initializing: Promise<void> | undefined;
  private dirty = false;
  private lastSnapshot: BoardSnapshot;
  private receiving = '';
  constructor(readonly store: BoardStore) {
    this.lastSnapshot = store.getSnapshot();
    const now = Date.now();
    this.state = {
      ready: false,
      restored: false,
      status: 'loading',
      message: '',
      boards: [],
      document: {
        schemaVersion: 1,
        kind: 'mieru-soccer-board',
        id: crypto.randomUUID(),
        name: t.untitled,
        createdAt: now,
        updatedAt: now,
        content: boardContent(this.lastSnapshot),
      },
    };
  }
  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private update(patch: Partial<WorkspaceState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  attach() {
    const unsubscribe = this.store.subscribe(() => {
      const next = this.store.getSnapshot(),
        before = this.lastSnapshot;
      this.lastSnapshot = next;
      if (!this.state.ready) return;
      const content = boardContent(next),
        previous = boardContent(before);
      if (
        (Object.keys(content) as (keyof typeof content)[]).every(
          (key) => content[key] === previous[key],
        )
      )
        return;
      this.dirty = true;
      this.update({
        document: { ...this.state.document, updatedAt: Date.now(), content },
        status: 'dirty',
      });
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush().catch(() => {}), 300);
    });
    const flush = () => {
      void this.flush().catch(() => {});
    };
    const visibility = () => {
      if (document.hidden) flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', visibility);
    this.initializing ??= this.initialize();
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', visibility);
      clearTimeout(this.timer);
      if (this.state.ready) flush();
    };
  }
  private async initialize() {
    try {
      const result = renameLegacy(await loadLibrary());
      const last =
        result.boards.find((b) => b.document.id === result.lastId) ??
        result.boards.sort(
          (a, b) => b.document.updatedAt - a.document.updatedAt,
        )[0];
      if (last) {
        this.store.replace(boardSnapshot(last.document.content));
        const catalog = await loadFormations().catch(() => null);
        if (catalog) this.store.setSaved(catalog.formations);
        last.document = {
          ...last.document,
          content: boardContent(this.store.getSnapshot()),
        };
        this.lastSnapshot = this.store.getSnapshot();
      }
      this.update({
        ready: true,
        restored: !!last,
        boards: result.boards,
        ...(last
          ? { document: last.document, status: 'saved' as const }
          : { status: 'dirty' as const }),
        message: result.skipped ? t.skipped : '',
      });
      this.dirty = !last;
      void navigator.storage?.persist?.().catch(() => {});
    } catch {
      this.update({ ready: true, status: 'error', message: t.loadError });
      this.dirty = true;
    }
  }
  flush(force = false): Promise<void> {
    clearTimeout(this.timer);
    if (!this.state.ready) return this.queue;
    if (!this.dirty && !force)
      return this.queue.then(() => {
        if (this.dirty && this.state.status === 'error')
          throw new Error(t.saveError);
      });
    const document = this.state.document;
    let row: StoredBoard;
    try {
      row = { document, thumbnail: thumbnail(boardSnapshot(document.content)) };
    } catch {
      this.update({ status: 'error', message: t.saveError });
      return Promise.reject(new Error(t.saveError));
    }
    this.dirty = false;
    this.update({ status: 'saving' });
    const task = saveBoards([row], document.id)
      .then(() => {
        const boards = [
          ...this.state.boards.filter((b) => b.document.id !== document.id),
          row,
        ];
        this.update({
          boards,
          ...(this.state.document === document
            ? { status: 'saved' as const, message: '' }
            : {}),
        });
      })
      .catch(() => {
        this.dirty = true;
        this.update({ status: 'error', message: t.saveError });
        throw new Error(t.saveError);
      });
    this.queue = Promise.all([this.queue, task.catch(() => {})]).then(() => {});
    return task;
  }
  private activate(document: BoardDocument) {
    this.store.replace(boardSnapshot(document.content));
    this.lastSnapshot = this.store.getSnapshot();
    this.dirty = false;
    this.update({ document, status: 'saved', message: '' });
  }
  async refresh() {
    const result = renameLegacy(await loadLibrary());
    this.update({
      boards: result.boards,
      ...(result.skipped ? { message: t.skipped } : {}),
    });
  }
  async open(id: string) {
    await this.flush();
    const row = this.state.boards.find((b) => b.document.id === id);
    if (!row) return;
    const catalog = await loadFormations();
    this.activate(row.document);
    this.store.setSaved(catalog.formations);
    await this.flush(true);
  }
  async create() {
    await this.flush();
    this.store.create();
    const now = Date.now(),
      document: BoardDocument = {
        schemaVersion: 1,
        kind: 'mieru-soccer-board',
        id: crypto.randomUUID(),
        name: t.untitled,
        createdAt: now,
        updatedAt: now,
        content: boardContent(this.store.getSnapshot()),
      };
    this.activate(document);
    this.dirty = true;
    await this.flush();
  }
  async rename(name: string) {
    name = name.trim().slice(0, 60);
    if (!name) return;
    this.update({
      document: { ...this.state.document, name, updatedAt: Date.now() },
    });
    this.dirty = true;
    await this.flush();
  }
  async import(boards: BoardDocument[]) {
    await this.flush();
    const copies: StoredBoard[] = boards.map((board) => {
      const document = structuredClone(board),
        now = Date.now();
      document.id = crypto.randomUUID();
      document.name =
        document.name.slice(0, 60 - t.copySuffix.length) + t.copySuffix;
      document.createdAt = now;
      document.updatedAt = now;
      const ids = new Map(
        document.content.savedFormations.map((f) => [
          f.id,
          'user-' + crypto.randomUUID(),
        ]),
      );
      document.content.savedFormations = document.content.savedFormations.map(
        (f) => ({ ...f, id: ids.get(f.id)! }),
      );
      for (const team of ['HOME', 'AWAY'] as const)
        document.content.formationIds[team] =
          ids.get(document.content.formationIds[team]) ??
          document.content.formationIds[team];
      document.content.steps = document.content.steps.map((step) => ({
        ...step,
        formationIds: {
          HOME: ids.get(step.formationIds.HOME) ?? step.formationIds.HOME,
          AWAY: ids.get(step.formationIds.AWAY) ?? step.formationIds.AWAY,
        },
      }));
      return {
        document,
        thumbnail: thumbnail(boardSnapshot(document.content)),
      };
    });
    if (!copies.length) return;
    for (const copy of copies)
      for (const formation of copy.document.content.savedFormations)
        await saveFormation(formation);
    await saveBoards(copies, copies[0].document.id);
    this.update({ boards: [...this.state.boards, ...copies] });
    this.activate(copies[0].document);
    this.update({ message: t.imported });
  }
  async duplicate() {
    await this.import([this.state.document]);
  }
  async remove(id: string) {
    await this.flush();
    if (this.state.document.id === id) {
      const other = this.state.boards.find((b) => b.document.id !== id);
      if (other) await this.open(other.document.id);
      else await this.create();
    }
    await removeBoard(id);
    this.update({
      boards: this.state.boards.filter((b) => b.document.id !== id),
    });
  }
  async importFile(file: File) {
    if (file.size > maxFileBytes) throw new Error(t.importError);
    const boards = parseBoards(await file.text());
    if (!boards) throw new Error(t.importError);
    await this.import(boards);
  }
  report(message: string) {
    this.update({ message });
  }
  waitUntilReady() {
    return this.initializing ?? Promise.resolve();
  }
  async receiveShare(hash: string) {
    if (hash === this.receiving) return;
    this.receiving = hash;
    const board = await readShareHash(hash);
    if (board) {
      try {
        await this.import([board]);
        history.replaceState(null, '', '#board');
      } catch {
        this.update({ message: t.saveError });
      }
    } else this.update({ message: t.importError });
  }
}

// 「作品」を「場面」に よびかえる前に 作った 名前のない場面は、新しい よび名で見せる
// （保存しなおすと、新しい名前で のこる）。
const legacyUntitled = '無題の作品';
function renameLegacy<T extends { boards: { document: BoardDocument }[] }>(
  result: T,
): T {
  for (const b of result.boards)
    if (b.document.name === legacyUntitled)
      b.document = { ...b.document, name: t.untitled };
  return result;
}
