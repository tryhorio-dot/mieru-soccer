import { tacticsJa as tt } from '../i18n/tactics-ja';
import { exportBoard } from '../domain/workspace/document';
import { stepsJa as st } from '../i18n/steps-ja';
import { useRef, useState, useSyncExternalStore } from 'react';
import type { Workspace } from './workspace';
import { IconButton } from '../ui/Icon';
import { workspaceJa as t } from '../i18n/workspace-ja';
import { boardSnapshot, portableBoard } from '../domain/workspace/document';
import { maxFileBytes } from '../domain/workspace/schema';
import { backupOf } from '../domain/workspace/schema';
import { pngOf } from '../export/png';
import { downloadFile, makeShareLink, safeFileName } from '../export/files';
export function WorkspaceControls({ workspace }: { workspace: Workspace }) {
  const state = useSyncExternalStore(
      workspace.subscribe,
      workspace.getSnapshot,
    ),
    dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [file, setFile] = useState<File | null>(null),
    [link, setLink] = useState('');
  const [pngFiles, setPngFiles] = useState<File[]>([]);
  const [hideNames, setHideNames] = useState(true);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (e) {
      setMessage(
        e instanceof Error && Object.values(t).some((v) => v === e.message)
          ? e.message
          : t.exportError,
      );
    } finally {
      setBusy(false);
    }
  };
  const prepare = async (kind: 'png' | 'board' | 'backup') => {
    setPngFiles([]);
    // 端末内の保存に失敗しても、ファイルに書き出して退避できる。
    await workspace.flush(true).catch(() => {});
    if (kind === 'backup') await workspace.refresh();
    const current = workspace.getSnapshot();
    const exported = exportBoard(current.document, hideNames);
    let blob: Blob, filename: string;
    if (kind === 'png') {
      const bounds = document
        .querySelector('.board-stage')
        ?.getBoundingClientRect();
      blob = await pngOf(
        boardSnapshot(exported.content),
        bounds?.width || 1200,
        bounds?.height || 800,
      );
      filename = safeFileName(current.document.name) + '.png';
    } else {
      const value =
        kind === 'backup'
          ? backupOf([
              ...current.boards
                .filter((row) => row.document.id !== current.document.id)
                .map((row) => exportBoard(row.document, hideNames)),
              exported,
            ])
          : portableBoard(exported);
      blob = new Blob([JSON.stringify(value)], { type: 'application/json' });
      if (blob.size > maxFileBytes) throw new Error(t.largeFile);
      filename =
        kind === 'backup'
          ? 'mieru-soccer-backup.json'
          : safeFileName(current.document.name) + '.tacboard';
    }
    setFile(new File([blob], filename, { type: blob.type }));
  };
  const status = {
    loading: t.loading,
    dirty: t.dirty,
    saving: t.saving,
    saved: t.saved,
    error: t.saveError,
  }[state.status];
  return (
    <>
      <IconButton
        icon="folder_open"
        label={t.open}
        onClick={() => {
          setName(state.document.name);
          setMessage('');
          setFile(null);
          setPngFiles([]);
          setLink('');
          dialog.current?.showModal();
          void run(async () => {
            await workspace.flush(true);
            await workspace.refresh();
          });
        }}
      />
      <dialog
        ref={dialog}
        className="board-settings workspace-dialog"
        aria-labelledby="workspace-title"
      >
        <div className="board-settings-heading">
          <h2 id="workspace-title">{t.title}</h2>
          <IconButton
            icon="close"
            label={t.close}
            onClick={() => dialog.current?.close()}
          />
        </div>
        <p role="status">{busy ? t.busy : status}</p>
        {message && <p role="alert">{message}</p>}
        {state.message && <p role="alert">{state.message}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => workspace.rename(name));
          }}
        >
          <label>
            {t.name}
            <input
              aria-label={t.name}
              value={name}
              disabled={busy}
              maxLength={60}
              required
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <IconButton
            icon="check"
            label={t.rename}
            type="submit"
            disabled={busy}
          />
        </form>
        <div className="workspace-actions">
          <IconButton
            icon="save"
            label={t.save}
            disabled={busy}
            onClick={() => void run(() => workspace.flush(true))}
          />
          <IconButton
            icon="add"
            label={t.create}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await workspace.create();
                setName(workspace.getSnapshot().document.name);
                setFile(null);
                setLink('');
              })
            }
          />
          <IconButton
            icon="content_copy"
            label={t.duplicate}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await workspace.duplicate();
                setName(workspace.getSnapshot().document.name);
                setFile(null);
                setLink('');
              })
            }
          />
        </div>
        <h3>{t.library}</h3>
        <div className="workspace-library">
          {[...state.boards]
            .sort((a, b) => b.document.updatedAt - a.document.updatedAt)
            .map((row) => (
              <article key={row.document.id}>
                <button
                  className="workspace-card secondary"
                  aria-label={t.openBoard + '：' + row.document.name}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await workspace.open(row.document.id);
                      dialog.current?.close();
                    })
                  }
                >
                  {row.thumbnail && (
                    <img src={row.thumbnail} alt="" width="300" height="200" />
                  )}
                  <strong>{row.document.name}</strong>
                </button>
                <IconButton
                  icon="delete"
                  label={t.remove + '：' + row.document.name}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(t.removeConfirm))
                      void run(async () => {
                        await workspace.remove(row.document.id);
                        setName(workspace.getSnapshot().document.name);
                        setFile(null);
                        setLink('');
                      });
                  }}
                />
              </article>
            ))}
        </div>
        <h3>{t.exportTitle}</h3>
        <label className="ink-check">
          <input
            type="checkbox"
            checked={hideNames}
            onChange={(e) => {
              setHideNames(e.target.checked);
              setFile(null);
              setPngFiles([]);
              setLink('');
            }}
          />
          {tt.hideNames}
        </label>
        <div className="workspace-actions">
          <button
            disabled={busy}
            onClick={() => void run(() => prepare('png'))}
          >
            {t.png}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await workspace.flush(true).catch(() => {});
                const current = workspace.getSnapshot(),
                  snapshot = boardSnapshot(
                    exportBoard(current.document, hideNames).content,
                  );
                const bounds = document
                  .querySelector('.board-stage')
                  ?.getBoundingClientRect();
                const files: File[] = [];
                for (const [index, step] of snapshot.steps.entries()) {
                  const blob = await pngOf(
                    {
                      ...snapshot,
                      activeStepId: step.id,
                      pieces: step.pieces,
                      annotations: [
                        ...step.annotations,
                        ...snapshot.sharedAnnotations,
                      ],
                    },
                    bounds?.width || 1200,
                    bounds?.height || 800,
                  );
                  files.push(
                    new File(
                      [blob],
                      safeFileName(current.document.name) +
                        '-' +
                        (index + 1) +
                        '.png',
                      { type: 'image/png' },
                    ),
                  );
                }
                setFile(null);
                setPngFiles(files);
              })
            }
          >
            {st.allPng}
          </button>
          <button
            disabled={busy}
            onClick={() => void run(() => prepare('board'))}
          >
            {t.tacboard}
          </button>
          <button
            disabled={busy}
            onClick={() => void run(() => prepare('backup'))}
          >
            {t.backup}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await workspace.flush().catch(() => {});
                const url = await makeShareLink(
                  exportBoard(workspace.getSnapshot().document, hideNames),
                );
                if (url) setLink(url);
                else setMessage(t.linkLong);
              })
            }
          >
            {t.link}
          </button>
        </div>
        {file && (
          <div className="prepared-file">
            <p>{file.name}</p>
            {navigator.canShare?.({ files: [file] }) && (
              <button
                onClick={() =>
                  void run(async () => {
                    try {
                      await navigator.share({ files: [file] });
                    } catch (e) {
                      if (!(
                        e instanceof DOMException && e.name === 'AbortError'
                      ))
                        setMessage(t.exportError);
                    }
                  })
                }
              >
                {t.share}
              </button>
            )}
            <button onClick={() => downloadFile(file)}>{t.download}</button>
          </div>
        )}
        {pngFiles.map((file) => (
          <div className="prepared-file" key={file.name}>
            <p>{file.name}</p>
            <button onClick={() => downloadFile(file)}>{t.download}</button>
          </div>
        ))}
        {link && (
          <div className="prepared-link">
            <label>
              {t.linkReady}
              <input
                aria-label={t.linkReady}
                readOnly
                value={link}
                onFocus={(e) => e.target.select()}
              />
            </label>
            <button
              onClick={() =>
                void run(async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    setMessage(t.linkCopied);
                  } catch {
                    setMessage(t.clipboardError);
                  }
                })
              }
            >
              {t.copyLink}
            </button>
          </div>
        )}
        <label className="file-import">
          {t.importFile}
          <input
            type="file"
            aria-label={t.importFile}
            accept=".tacboard,.json,application/json"
            disabled={busy}
            onChange={(e) => {
              const incoming = e.target.files?.[0];
              e.target.value = '';
              if (incoming)
                void run(async () => {
                  await workspace.importFile(incoming);
                  setName(workspace.getSnapshot().document.name);
                  setFile(null);
                  setLink('');
                  dialog.current?.close();
                });
            }}
          />
        </label>
        <p>{t.backupNote}</p>
      </dialog>
    </>
  );
}
