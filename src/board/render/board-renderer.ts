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
    ctx.shadowColor = '#102d2866';
    ctx.shadowBlur = piece.id === draggedId ? 12 : 3;
    ctx.shadowOffsetY = piece.id === draggedId ? 5 : 2;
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
    ctx.strokeStyle = piece.kind === 'BALL' ? '#183b30' : '#ffffff';
    ctx.stroke();
    if (piece.kind === 'BALL') {
      ctx.fillStyle = '#183b30';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const angle = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const px = Math.cos(angle) * 4.5,
          py = Math.sin(angle) * 4.5;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      if (!home) {
        ctx.beginPath();
        ctx.arc(0, 0, radius - 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = home && piece.role === 'GK' ? '#243328' : '#ffffff';
      ctx.font = '750 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(piece.label, 0, 0.5);
    }
    ctx.restore();
  }
  ctx.restore();
}
