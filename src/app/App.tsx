import { Workspace } from './workspace';
import { installFileHandling } from './file-handling';
import { workspaceJa as wt } from '../i18n/workspace-ja';
import { Icon, IconButton } from '../ui/Icon';
import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useRef,
  useSyncExternalStore,
} from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { ja } from '../i18n/ja';
import { QuizPage } from './QuizPage';
import { TikiTakaPage } from './TikiTakaPage';
import { ArtPlayer } from './ArtPlayer';
// フリーボードと ペンの試作は、ひらいたときに読みこむ（はじめの読みこみを 軽くする）。
const BoardPage = lazy(() =>
  import('./BoardPage').then((m) => ({ default: m.BoardPage })),
);
const PenTrial = lazy(() =>
  import('./PenTrial').then((m) => ({ default: m.PenTrial })),
);
import { PixelIcon } from './PixelIcon';
import { tikitakaJa } from '../i18n/tikitaka-ja';
import { quizJa } from '../i18n/quiz-ja';
import { BoardStore } from '../board/store';
import {
  installTapSound,
  loadSoundSetting,
  setSoundEnabled,
  soundEnabled,
  subscribeSound,
} from '../sound/sound';

export function App() {
  const readRoute = () =>
    window.location.hash === '#board' ||
    window.location.hash.startsWith('#share=')
      ? 'board'
      : window.location.hash === '#quiz'
        ? 'quiz'
        : window.location.hash === '#tikitaka'
          ? 'tikitaka'
          : window.location.hash === '#pen-trial'
            ? 'pen'
            : 'home';
  const [route, setRoute] = useState(readRoute);
  const [boardStore] = useState(() => new BoardStore());
  const [workspace] = useState(() => new Workspace(boardStore));
  const ws = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const restoredRoute = useRef(false);
  useEffect(() => workspace.attach(), [workspace]);
  // 操作音：ボタンなどを押したときに鳴らす。前に選んだオン・オフを読む。
  useEffect(() => {
    void loadSoundSetting();
    return installTapSound();
  }, []);
  const sound = useSyncExternalStore(subscribeSound, soundEnabled);
  useEffect(() => {
    installFileHandling(workspace);
  }, [workspace]);
  useEffect(() => {
    if (!ws.ready || restoredRoute.current) return;
    restoredRoute.current = true;
    // 起動時はホームで「フリーボード」「もんだい」を選んでもらう。
    // 最後の作品は読み込み済みなので、フリーボードを選ぶとすぐに開く。
    if (location.hash.startsWith('#share='))
      void workspace.receiveShare(location.hash);
  }, [ws.ready, workspace]);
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
      className={
        'app-shell' +
        (route === 'board'
          ? ' board-shell'
          : route === 'quiz' || route === 'tikitaka'
            ? ' quiz-shell'
            : '')
      }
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
          {/* ホームでは、アイコンと つみきの文字の ロゴ。ほかの画面は アイコンと画面の名前。 */}
          {route === 'home' ? (
            <img
              className="brand-logo"
              src={import.meta.env.BASE_URL + 'logo.svg'}
              alt=""
              width="260"
              height="44"
            />
          ) : (
            <img
              src={import.meta.env.BASE_URL + 'icon.svg'}
              alt=""
              width="44"
              height="44"
            />
          )}
          <span className={route === 'home' ? 'visually-hidden' : undefined}>
            {route === 'board' && ws.ready
              ? ws.document.name
              : route === 'quiz'
                ? quizJa.mode.title
                : route === 'tikitaka'
                  ? tikitakaJa.title
                  : ja.appName}
          </span>
        </a>
        <div className="header-actions">
          {/* 音のオン・オフは、どの画面でも切りかえられる。 */}
          <IconButton
            icon={sound ? 'soundOn' : 'soundOff'}
            label={sound ? ja.soundOff : ja.soundOn}
            className="sound-toggle"
            onClick={() => setSoundEnabled(!sound)}
          />
          {route === 'board' || route === 'quiz' || route === 'tikitaka' ? (
            <>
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
            </>
          ) : null}
        </div>
      </header>
      <main>
        {/* 更新のお知らせは、いちばん上に出す（下にあると気づきにくい）。 */}
        {needRefresh && route !== 'board' && route !== 'quiz' && (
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
        {route === 'board' ? (
          <>
            <>
              {ws.ready ? (
                <Suspense fallback={<p role="status">{wt.loading}</p>}>
                  <BoardPage store={boardStore} workspace={workspace} />
                </Suspense>
              ) : (
                <p role="status">{wt.loading}</p>
              )}
            </>
          </>
        ) : route === 'tikitaka' ? (
          ws.ready ? (
            <TikiTakaPage store={boardStore} />
          ) : (
            <p role="status">{wt.loading}</p>
          )
        ) : route === 'quiz' ? (
          ws.ready ? (
            <QuizPage store={boardStore} />
          ) : (
            <p role="status">{wt.loading}</p>
          )
        ) : route === 'pen' ? (
          <>
            <a className="button-link pen-back" href="#">
              {ja.backHome}
            </a>
            <Suspense fallback={null}>
              <PenTrial />
            </Suspense>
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
                <nav className="mode-picker" aria-label={ja.modesTitle}>
                  <a className="mode-card mode-tikitaka" href="#tikitaka">
                    <strong>
                      <PixelIcon name="ball" />
                      {tikitakaJa.title}
                    </strong>
                    <span>{tikitakaJa.homeDetail}</span>
                  </a>
                  <a className="mode-card mode-quiz" href="#quiz">
                    <strong>
                      <PixelIcon name="cone" />
                      {ja.quizMode}
                    </strong>
                    <span>{ja.quizModeDetail}</span>
                  </a>
                  <a className="mode-card mode-board" href="#board">
                    <strong>
                      <PixelIcon name="board" />
                      {ja.freeBoard}
                    </strong>
                    <span>{ja.freeBoardDetail}</span>
                  </a>
                </nav>
                <div className="pen-entry">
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
                  <ArtPlayer id="art-home-1" team="HOME" className="one" />
                  <ArtPlayer id="art-home-2" team="HOME" className="two" />
                  <ArtPlayer id="art-away-1" team="AWAY" className="three" />
                  <span className="ball" />
                  <svg
                    className="pass"
                    viewBox="0 0 400 300"
                    aria-hidden="true"
                  >
                    <path d="M146 228 Q215 195 245 100" />
                    <path d="m226 110 19-10 3 23" />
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
        {route !== 'board' && route !== 'quiz' && ws.message && (
          <p role="alert">{ws.message}</p>
        )}
      </main>
      <footer>
        <span>{ja.footer}</span>
        <small>{ja.hostingNote}</small>
      </footer>
    </div>
  );
}
