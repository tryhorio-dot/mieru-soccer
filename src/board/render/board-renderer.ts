import { drawPixelPlayer } from './pixel-players';
import { contrastText } from '../../domain/board/appearance';
import { defaultAppearance, pixelPlayers } from '../../domain/board/model';
import type { PieceAppearance } from '../../domain/board/model';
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
  appearance: PieceAppearance = defaultAppearance,
  previous: readonly BoardPiece[] = [],
) {
  ctx.clearRect(0, 0, view.widthPx, view.heightPx);
  ctx.save();
  const bounds = screenBounds(view);
  ctx.beginPath();
  ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.clip();
  for (const [layer, alpha] of [
    [previous, 0.22],
    [pieces, 1],
  ] as const)
    for (const piece of pixelPlayers(appearance)
      ? // ドット絵は、画面の奥（上）の選手から描いて、手前の選手が重なるようにする。
        [...layer].sort((a, b) => toScreen(a, view).y - toScreen(b, view).y)
      : layer) {
      if (!visiblePoint(piece, view)) continue;
      const { x, y } = toScreen(piece, view);
      // ドット絵の選手（ボールは いつもの見た目）。
      if (pixelPlayers(appearance) && piece.kind === 'PLAYER') {
        ctx.save();
        ctx.globalAlpha = alpha;
        drawPixelPlayer(
          ctx,
          piece,
          x,
          y,
          appearance,
          playerText(piece, labelMode),
          labels,
          alpha === 1 && (piece.id === selectedId || piece.id === draggedId),
          view.scale,
        );
        ctx.restore();
        continue;
      }
      const radius =
        piece.kind === 'BALL' ? 10 : { S: 12, M: 16, L: 21 }[appearance.size];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      const sprite = pieceSprite(
        piece,
        radius,
        labels,
        piece.role === 'GK'
          ? piece.teamId === 'HOME'
            ? appearance.homeGkColor
            : appearance.awayGkColor
          : piece.teamId === 'HOME'
            ? appearance.homeColor
            : appearance.awayColor,
        playerText(piece, labelMode),
        ctx.canvas.width / view.widthPx,
      );
      ctx.drawImage(sprite, -40, -40, 80, 80);
      if (alpha === 1 && (piece.id === selectedId || piece.id === draggedId)) {
        tracePieceShape(ctx, piece, radius);
        ctx.strokeStyle = '#f6fff8';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ctx.restore();
    }
  ctx.restore();
  drawPieceNotes(ctx, pieces, view);
}

// 色だけに頼らずチームを見分けられるよう、相手チームの選手は角の丸い四角にする。
// 輪郭の色と太さは両チーム共通（選択中だけ太い白線）。
function tracePieceShape(
  ctx: CanvasRenderingContext2D,
  piece: BoardPiece,
  radius: number,
) {
  ctx.beginPath();
  if (piece.kind === 'PLAYER' && piece.teamId === 'AWAY') {
    const half = radius * 0.9;
    ctx.roundRect(-half, -half, half * 2, half * 2, radius * 0.38);
  } else ctx.arc(0, 0, radius, 0, Math.PI * 2);
}

// 影・輪郭・背番号はコマの見た目が変わる時だけ描く。ドラッグ中は画像を移動する。
const pieceSprites = new Map<string, HTMLCanvasElement>();
function pieceSprite(
  piece: BoardPiece,
  radius: number,
  labels: boolean,
  color: string,
  text: string,
  pixelRatio: number,
): HTMLCanvasElement {
  const ratio = Math.max(1, Math.min(4, pixelRatio));
  const key = [
    piece.kind,
    piece.teamId,
    piece.role,
    color,
    text,
    radius,
    labels,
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
  ctx.fillStyle = piece.kind === 'BALL' ? '#ffffff' : color;
  tracePieceShape(ctx, piece, radius);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#ffffff';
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
    ctx.fillStyle = contrastText(color);
    ctx.font =
      '750 ' +
      String(
        ((text.length > 2 ? 11 : text.length > 1 ? 12 : 15) * radius) / 16,
      ) +
      'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (labels) ctx.fillText(text, 0, 0.5);
  }

  if (pieceSprites.size >= 128) pieceSprites.clear();
  pieceSprites.set(key, canvas);
  return canvas;
}

// 目印と吹き出しはコマの上に、画面サイズに合わせた文字で描く。
function drawPieceNotes(
  ctx: CanvasRenderingContext2D,
  pieces: readonly BoardPiece[],
  view: Viewport,
) {
  ctx.save();
  ctx.font = '700 14px system-ui,sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const piece of pieces) {
    if (!visiblePoint(piece, view)) continue;
    const p = toScreen(piece, view);
    if (piece.isMe) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5,
          radius = i % 2 ? 5 : 11;
        const x = p.x + 20 + Math.cos(angle) * radius,
          y = p.y - 20 + Math.sin(angle) * radius;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffe570';
      ctx.strokeStyle = '#12372b';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }
    const text = [piece.isMe ? piece.meName : '', piece.bubble?.text]
      .filter(Boolean)
      .join('\n');
    if (!text) continue;
    const max = Math.max(32, Math.min(220, view.widthPx - 16));
    const chars = Array.from(text),
      lines: string[] = [];
    let line = '';
    for (const char of chars) {
      if (char === '\n') {
        lines.push(line);
        line = '';
        continue;
      }
      if (ctx.measureText(line + char).width > max - 20) {
        lines.push(line);
        line = char;
      } else line += char;
    }
    if (line) lines.push(line);
    const width = Math.min(
        max,
        Math.max(...lines.map((s) => ctx.measureText(s).width)) + 20,
      ),
      height = lines.length * 20 + 12;
    const x = Math.max(4, Math.min(view.widthPx - width - 4, p.x - width / 2));
    const y =
      p.y - height - 32 >= 4
        ? p.y - height - 32
        : Math.min(view.heightPx - height - 4, p.y + 28);
    ctx.fillStyle = '#fffdf3';
    ctx.strokeStyle = '#12372b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#12372b';
    lines.forEach((text, i) =>
      ctx.fillText(text, x + width / 2, y + 16 + i * 20),
    );
  }
  ctx.restore();
}
