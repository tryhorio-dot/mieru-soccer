import { useRef, useSyncExternalStore } from 'react';
import type { BoardStore } from '../board/store';
import { IconButton } from '../ui/Icon';
import { tacticsJa as t } from '../i18n/tactics-ja';
import { pieceLabel } from '../i18n/board-ja';
export function PieceOptions({
  store,
  dialogRef,
}: {
  store: BoardStore;
  dialogRef: React.RefObject<HTMLDialogElement | null>;
}) {
  const s = useSyncExternalStore(store.subscribe, store.getSnapshot),
    player = s.pieces.find((p) => p.id === s.selectedId && p.kind === 'PLAYER');
  const draft = useRef<HTMLInputElement>(null);
  return (
    <dialog
      ref={dialogRef}
      className="board-settings"
      aria-labelledby="piece-heading"
    >
      <div className="board-settings-heading">
        <h2 id="piece-heading">{t.playerMenu}</h2>
        <IconButton
          icon="close"
          label={t.close}
          onClick={() => dialogRef.current?.close()}
        />
      </div>
      <label>
        {t.player}
        <select
          aria-label={t.player}
          value={player?.id ?? ''}
          onChange={(e) => store.select(e.target.value)}
        >
          <option value="">{t.choose}</option>
          {s.pieces
            .filter((p) => p.kind === 'PLAYER')
            .map((p) => (
              <option key={p.id} value={p.id}>
                {pieceLabel(p, s.overlays.labelMode)}
              </option>
            ))}
        </select>
      </label>
      {player && (
        <>
          <IconButton
            icon="circle"
            label={t.makeOwner}
            aria-pressed={s.overlays.ownerId === player.id}
            onClick={() =>
              store.setOverlays({ ownerId: player.id, passLanes: true })
            }
          />
          <label className="ink-check">
            <input
              type="checkbox"
              checked={player.isMe ?? false}
              onChange={(e) =>
                store.setPieceInfo(player.id, { isMe: e.target.checked })
              }
            />
            {t.me}
          </label>
          {player.isMe && (
            <form
              key={s.activeStepId + player.id + player.meName + '-name'}
              onSubmit={(e) => {
                e.preventDefault();
                const text = new FormData(e.currentTarget).get('name');
                if (typeof text === 'string')
                  store.setPieceInfo(player.id, {
                    meName: text.trim().slice(0, 30),
                  });
              }}
            >
              <label>
                {t.meName}
                <input
                  name="name"
                  aria-label={t.meName}
                  maxLength={30}
                  defaultValue={player.meName ?? ''}
                />
              </label>
              <IconButton type="submit" icon="check" label={t.apply} />
            </form>
          )}
          <label>
            {t.bubble}
            <select
              aria-label={t.bubble}
              value={
                player.bubble?.text
                  ? t.presets.includes(player.bubble.text)
                    ? player.bubble.text
                    : 'CUSTOM'
                  : ''
              }
              onChange={(e) => {
                if (e.target.value === 'CUSTOM') {
                  draft.current?.focus();
                  return;
                }
                store.setPieceInfo(player.id, {
                  bubble: e.target.value ? { text: e.target.value } : undefined,
                });
              }}
            >
              <option value="">{t.none}</option>
              {t.presets.map((text) => (
                <option key={text}>{text}</option>
              ))}
              <option value="CUSTOM">{t.custom}</option>
            </select>
          </label>
          <form
            key={s.activeStepId + player.id + player.bubble?.text + '-bubble'}
            onSubmit={(e) => {
              e.preventDefault();
              const text = new FormData(e.currentTarget).get('bubble');
              if (typeof text === 'string')
                store.setPieceInfo(player.id, {
                  bubble: text.trim()
                    ? { text: text.trim().slice(0, 80) }
                    : undefined,
                });
            }}
          >
            <label>
              {t.customBubble}
              <input
                ref={draft}
                name="bubble"
                aria-label={t.customBubble}
                maxLength={80}
                defaultValue={player.bubble?.text ?? ''}
              />
            </label>
            <IconButton type="submit" icon="check" label={t.apply} />
          </form>
        </>
      )}
      <p>{t.stepNote}</p>
      <IconButton
        icon="close"
        label={t.close}
        onClick={() => dialogRef.current?.close()}
      />
    </dialog>
  );
}
