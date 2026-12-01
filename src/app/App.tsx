import { Workspace } from './workspace';
import { installFileHandling } from './file-handling';
import { workspaceJa as wt } from '../i18n/workspace-ja';
import { Icon, IconButton } from '../ui/Icon';
import { boardJa } from '../i18n/board-ja';
import { useEffect, useState, useRef, useSyncExternalStore } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { ja } from '../i18n/ja';
import { PenTrial } from './PenTrial';
import { BoardPage } from './BoardPage';
import { BoardStore } from '../board/store';

export function App() {
  const readRoute = () =>
    window.location.hash === '#board' ||
    window.location.hash.startsWith('#share=')
      ? 'board'
      : window.location.hash === '#pen-trial'
        ? 'pen'
        : 'home';
  const [route, setRoute] = useState(readRoute);
  const [boardStore] = useState(() => new BoardStore());
  const [workspace] = useState(() => new Workspace(boardStore));
  const ws = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const restoredRoute = useRef(false);
  useEffect(() => workspace.attach(), [workspace]);
  useEffect(() => {
    installFileHandling(workspace);
  }, [workspace]);
  useEffect(() => {
    if (!ws.ready || restoredRoute.current) return;
    restoredRoute.current = true;
    if (location.hash.startsWith('#share='))
      void workspace.receiveShare(location.hash);
    else if (ws.restored && !location.hash) location.hash = 'board';
  }, [ws.ready, ws.restored, workspace]);
  useEffect(() => {
    const change = () => {
      setRoute(readRoute());
      if (location.hash.startsWith('#share=') && workspace.getSnapshot().ready)
        void workspace.receiveShare(location.hash);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [workspace]);
  const [helpOpen, setHelpOpen] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const applyUpdate = () => {
    void workspace
      .flush()
      .then(() => updateServiceWorker(true))
      .catch(() => {});
  };
  return (
    <div
      className={'app-shell' + (route === 'board' ? ' board-shell' : '')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (file) {
          e.preventDefault();
          void (async () => {
            await workspace.waitUntilReady();
            await workspace.importFile(file);
            location.hash = 'board';
          })().catch(() => workspace.report(wt.importError));
        }
      }}
    >
      <header className="header">
        <a className="brand" href="#" aria-label={ja.appName}>
          <img
            src={import.meta.env.BASE_URL + 'icon.svg'}
            alt=""
            width="44"
            height="44"
          />
          <span>
            {route === 'board' && ws.ready ? ws.document.name : ja.appName}
          </span>
        </a>
        {route === 'board' ? (
          <div className="header-actions">
            {needRefresh && (
              <>
                <IconButton
                  icon="restart_alt"
                  label={ja.updateNow}
                  badge={ja.updateBadge}
                  aria-describedby="board-update-note"
                  onClick={applyUpdate}
                />
                <span
                  id="board-update-note"
                  className="visually-hidden"
                  role="status"
                >
                  {ja.updateTitle}
                </span>
              </>
            )}
            <a
              className="button-link board-back material-icon-link"
              href="#"
              aria-label={ja.backHome}
              title={ja.backHome}
            >
              <Icon name="home" />
              <span className="visually-hidden">{ja.backHome}</span>
            </a>
          </div>
        ) : (
          <span className="stage">{ja.previewStage}</span>
        )}
      </header>
      <main>
        {route === 'board' ? (
          <>
            <>
              {ws.ready ? (
                <BoardPage store={boardStore} workspace={workspace} />
              ) : (
                <p role="status">{wt.loading}</p>
              )}
            </>
          </>
        ) : route === 'pen' ? (
          <>
            <a className="button-link pen-back" href="#">
              {ja.backHome}
            </a>
            <PenTrial />
          </>
        ) : (
          <>
            <section className="hero" aria-labelledby="welcome-title">
              <div className="hero-copy">
                <p className="eyebrow">{ja.eyebrow}</p>
                <h1 id="welcome-title">
                  {ja.titleFirst}
                  <br />
                  <span>{ja.titleSecond}</span>
                </h1>
                <p className="intro">{ja.intro}</p>
                <div className="progress">
                  <strong>{ja.milestone}</strong>
                  <p>{ja.milestoneDetail}</p>
                </div>
                <div className="pen-entry">
                  <a className="button-link primary" href="#board">
                    {boardJa.open}
                  </a>
                  <a className="button-link primary" href="#pen-trial">
                    {ja.openPen}
                  </a>
                  <button
                    type="button"
                    aria-label={helpOpen ? ja.closeHelp : ja.installHelp}
                    aria-expanded={helpOpen}
                    aria-controls="install-help"
                    onClick={() => setHelpOpen(!helpOpen)}
                  >
                    {helpOpen ? ja.closeHelp : ja.installHelp}
                  </button>
                </div>
              </div>
              <div className="pitch-art" role="img" aria-label={ja.pitchAlt}>
                <div className="pitch-frame">
                  <div className="half-line" />
                  <div className="centre-circle" />
                  <div className="penalty left" />
                  <div className="penalty right" />
                  <span className="piece home one" />
                  <span className="piece home two" />
                  <span className="piece away three" />
                  <span className="ball" />
                  <svg
                    className="pass"
                    viewBox="0 0 400 300"
                    aria-hidden="true"
                  >
                    <path d="M130 215 Q210 190 245 95" />
                    <path d="m226 105 19-10 3 23" />
                  </svg>
                </div>
              </div>
            </section>
            {helpOpen && (
              <section
                className="install-help"
                id="install-help"
                aria-labelledby="install-title"
              >
                <h2 id="install-title">{ja.installHelp}</h2>
                <p>{ja.chromeHelp}</p>
                <p>{ja.safariHelp}</p>
                <p>{ja.installNote}</p>
              </section>
            )}
            <section className="notes">
              <article>
                <span aria-hidden="true" className="note-icon">
                  ✓
                </span>
                <div>
                  <h2>{ja.offline}</h2>
                  <p>{ja.offlineDetail}</p>
                </div>
              </article>
              <article>
                <span aria-hidden="true" className="note-icon">
                  ⌂
                </span>
                <div>
                  <h2>{ja.privacy}</h2>
                  <p>{ja.privacyDetail}</p>
                </div>
              </article>
            </section>
          </>
        )}
        {route !== 'board' && ws.message && <p role="alert">{ws.message}</p>}
        {needRefresh && route !== 'board' && (
          <section
            className="update"
            role="alert"
            aria-labelledby="update-title"
          >
            <h2 id="update-title">{ja.updateTitle}</h2>
            <p>{ja.updateNote}</p>
            <div className="actions">
              <button aria-label={ja.updateNow} onClick={applyUpdate}>
                {ja.updateNow}
              </button>
              <button
                className="secondary"
                aria-label={ja.updateLater}
                onClick={() => setNeedRefresh(false)}
              >
                {ja.updateLater}
              </button>
            </div>
          </section>
        )}
      </main>
      <footer>
        <span>{ja.footer}</span>
        <small>{ja.hostingNote}</small>
      </footer>
    </div>
  );
}
