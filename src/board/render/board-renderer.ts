import { playerText } from '../../i18n/board-ja';
import type { PlayerLabelMode } from '../../domain/board/positions';
import { screenBounds, visiblePoint } from '../../domain/board/navigation';
import { pitchMarks } from '../../domain/board/pitch';
import { toScreen } from '../../domain/board/viewport';
import type { Viewport } from '../../domain/board/viewport';
import type { BoardPiece, PitchFormat } from '../../domain/board/model';

export function drawPitch(
  ctx: CanvasRenderingContext2D,
  format: PitchFormat,
  view: Viewport,
) {
  ctx.clearRect(0, 0, view.widthPx, view.heightPx);
  ctx.fillStyle = '#dce9e0';
  ctx.fillRect(0, 0, view.widthPx, view.heightPx);
  ctx.save();
  const bounds = screenBounds(view);
  ctx.beginPath();
  ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.clip();
  ctx.translate(view.originX, view.originY);
  if (view.rotated) {
    ctx.translate(format.widthM * view.scale, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.scale(view.scale, view.scale);
  ctx.fillStyle = '#23734b';
  ctx.fillRect(0, 0, format.lengthM, format.widthM);
  for (let i = 0; i < 8; i += 2) {
    ctx.fillStyle = '#ffffff09';
    ctx.fillRect(
      (i * format.lengthM) / 8,
      0,
      format.lengthM / 8,
      format.widthM,
    );
  }
  ctx.strokeStyle = '#f6fff8';
  ctx.fillStyle = '#f6fff8';
  ctx.lineWidth = Math.max(0.12, 1.4 / view.scale);
  for (const mark of pitchMarks(format)) {
    ctx.beginPath();
    if (mark.type === 'line') {
      ctx.moveTo(mark.x1, mark.y1);
      ctx.lineTo(mark.x2, mark.y2);
    }
    if (mark.type === 'rect') ctx.rect(mark.x, mark.y, mark.width, mark.height);
    if (mark.type === 'circle')
      ctx.arc(mark.x, mark.y, mark.radius, 0, Math.PI * 2);
    if (mark.type === 'arc')
      ctx.arc(mark.x, mark.y, mark.radius, mark.start, mark.end);
    if (mark.type === 'circle' && mark.filled) ctx.fill();
    else ctx.stroke();
  }
  ctx.restore();
}
export function drawPieces(
  ctx: CanvasRenderingContext2D,
  pieces: readonly BoardPiece[],
  view: Viewport,
  selectedId: string,
  draggedId?: string,
  labels = true,
  labelMode: PlayerLabelMode = 'NUMBER',
) {
  ctx.clearRect(0, 0, view.widthPx, view.heightPx);
  ctx.save();
  const bounds = screenBounds(view);
  ctx.beginPath();
  ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.clip();
  for (const piece of pieces) {
    if (!visiblePoint(piece, view)) continue;
    const { x, y } = toScreen(piece, view);
    const radius =
      (piece.kind === 'BALL' ? 10 : 16) * (piece.id === draggedId ? 1.12 : 1);
    ctx.save();
    ctx.translate(x, y);
    if (piece.id === selectedId) {
      ctx.beginPath();
      ctx.arc(0, 0, radius + 5, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#773a00';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, radius + 7, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff3cc';
      ctx.stroke();
    }
    const sprite = pieceSprite(
      piece,
      radius,
      labels,
      playerText(piece, labelMode),
      piece.id === draggedId,
      ctx.canvas.width / view.widthPx,
    );
    ctx.drawImage(sprite, -40, -40, 80, 80);
    ctx.restore();
  }
  ctx.restore();
}

// 影・輪郭・背番号はコマの見た目が変わる時だけ描く。ドラッグ中は画像を移動する。
const pieceSprites = new Map<string, HTMLCanvasElement>();
function pieceSprite(
  piece: BoardPiece,
  radius: number,
  labels: boolean,
  text: string,
  dragged: boolean,
  pixelRatio: number,
): HTMLCanvasElement {
  const ratio = Math.max(1, Math.min(4, pixelRatio));
  const key = [
    piece.kind,
    piece.teamId,
    piece.role,
    text,
    radius,
    labels,
    dragged,
    ratio,
  ].join('|');
  const cached = pieceSprites.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(80 * ratio);
  canvas.height = Math.ceil(80 * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を利用できません');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.translate(40, 40);
  ctx.shadowColor = '#102d2866';
  ctx.shadowBlur = dragged ? 12 : 3;
  ctx.shadowOffsetY = dragged ? 5 : 2;
  const home = piece.teamId === 'HOME';
  ctx.fillStyle =
    piece.kind === 'BALL'
      ? '#ffffff'
      : piece.role === 'GK'
        ? home
          ? '#f6c849'
          : '#733e9d'
        : home
          ? '#1e5bd8'
          : '#c53b3b';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2;
  ctx.strokeStyle = piece.kind === 'BALL' ? '#20282b' : '#ffffff';
  ctx.stroke();
  if (piece.kind === 'BALL') {
    // 白い六角パネルと、中央・外周の黒い五角パネルを描く。
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius - 0.8, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = '#69777b';
    ctx.lineWidth = 0.8;
    const polygon = (x: number, y: number, r: number, angle: number) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = angle + (i * Math.PI * 2) / 5;
        const px = x + Math.cos(a) * r,
          py = y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.4, Math.sin(a) * radius * 0.4);
      ctx.lineTo(Math.cos(a) * radius * 0.83, Math.sin(a) * radius * 0.83);
      ctx.stroke();
      ctx.fillStyle = '#20282b';
      polygon(
        Math.cos(a) * radius,
        Math.sin(a) * radius,
        radius * 0.34,
        a + Math.PI,
      );
      ctx.fill();
    }
    ctx.fillStyle = '#20282b';
    polygon(0, 0, radius * 0.43, -Math.PI / 2);
    ctx.fill();
    ctx.restore();
  } else {
    if (!home) {
      ctx.beginPath();
      ctx.arc(0, 0, radius - 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = home && piece.role === 'GK' ? '#243328' : '#ffffff';
    ctx.font =
      '750 ' +
      (text.length > 2 ? '11' : text.length > 1 ? '12' : '15') +
      'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (labels) ctx.fillText(text, 0, 0.5);
  }

  if (pieceSprites.size >= 128) pieceSprites.clear();
  pieceSprites.set(key, canvas);
  return canvas;
}
