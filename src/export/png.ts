import { attachedAnnotations } from '../domain/board/steps';
import type { BoardSnapshot } from '../domain/board/model';
import { boardViewport } from '../domain/board/navigation';
import { visiblePieces } from '../domain/board/overlays';
import { drawPitch, drawPieces } from '../board/render/board-renderer';
import { drawAnnotations } from '../board/render/annotation-renderer';
import {
  OverlayRenderer,
  drawOffsideMarkers,
} from '../board/render/overlay-renderer';
export function renderBoard(
  snapshot: BoardSnapshot,
  width = 1200,
  height = 800,
  ratio = 1,
  rotate?: boolean, // グラウンドの向き（省くと 欄の形で決める）
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = Math.ceil(width * ratio);
  out.height = Math.ceil(height * ratio);
  const result = out.getContext('2d');
  if (!result) throw new Error('Canvas 2D を利用できません');
  const view = boardViewport(
    width,
    height,
    snapshot.pitch,
    snapshot.viewMode,
    snapshot.homeAttacksRight,
    snapshot.camera,
    rotate,
  );
  const layer = () => {
    const c = document.createElement('canvas');
    c.width = out.width;
    c.height = out.height;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return ctx;
  };
  const pitch = layer();
  drawPitch(pitch, snapshot.pitch, view);
  result.drawImage(pitch.canvas, 0, 0);
  const overlay = layer();
  const lines = new OverlayRenderer(overlay).draw(
    snapshot.pieces,
    snapshot.pitch,
    view,
    snapshot.overlays,
    snapshot.homeAttacksRight,
    false,
    snapshot.appearance,
  );
  result.drawImage(overlay.canvas, 0, 0);
  const ink = layer();
  drawAnnotations(
    ink,
    snapshot.drawing.visible
      ? attachedAnnotations(snapshot.annotations, snapshot.pieces)
      : [],
    view,
    null,
  );
  result.drawImage(ink.canvas, 0, 0);
  const pieces = layer(),
    displayed = visiblePieces(snapshot.pieces, snapshot.overlays);
  drawPieces(
    pieces,
    displayed,
    view,
    '',
    undefined,
    snapshot.overlays.labels,
    snapshot.overlays.labelMode,
    snapshot.appearance,
    snapshot.playback.onionSkin
      ? visiblePieces(
          snapshot.steps[
            Math.max(
              0,
              snapshot.steps.findIndex(
                (step) => step.id === snapshot.activeStepId,
              ) - 1,
            )
          ].pieces,
          snapshot.overlays,
        ).filter(() => snapshot.steps[0].id !== snapshot.activeStepId)
      : [],
  );
  if (snapshot.overlays.highlightOffside)
    drawOffsideMarkers(pieces, displayed, view, lines);
  result.drawImage(pieces.canvas, 0, 0);
  return out;
}
export function thumbnail(snapshot: BoardSnapshot): string {
  const source = renderBoard(snapshot);
  const small = document.createElement('canvas');
  small.width = 300;
  small.height = 200;
  small.getContext('2d')!.drawImage(source, 0, 0, 300, 200);
  return small.toDataURL('image/png');
}
export async function pngOf(
  snapshot: BoardSnapshot,
  width = 1200,
  height = 800,
): Promise<Blob> {
  const canvas = renderBoard(snapshot, width, height, 2);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('画像を書き出せません')),
      'image/png',
    ),
  );
}
