import {
  coverCircles,
  offsideLines,
  overlayPlayers,
  shownOffsideLines,
  zoneLines,
} from '../../domain/board/overlays';
import type { OffsideLine, OverlayOptions } from '../../domain/board/overlays';
import { voronoiCells } from '../../domain/board/voronoi';
import type { TerritoryCell } from '../../domain/board/voronoi';
import type {
  BoardPiece,
  PieceAppearance,
  PitchFormat,
} from '../../domain/board/model';
import type { Viewport } from '../../domain/board/viewport';
import { screenBounds, visiblePoint } from '../../domain/board/navigation';
import { toScreen } from '../../domain/board/viewport';
import { overlayJa as t } from '../../i18n/overlay-ja';
export class OverlayRenderer {
  private lastPieces: readonly BoardPiece[] | undefined;
  private lastPitch: PitchFormat | undefined;
  private lastIncludeGk = true;
  private lastIncludeOutside = false;
  private cells: TerritoryCell[] = [];
  constructor(private ctx: CanvasRenderingContext2D) {}
  draw(
    pieces: readonly BoardPiece[],
    pitch: PitchFormat,
    view: Viewport,
    options: OverlayOptions,
    homeAttacksRight: boolean,
    includeOutside: boolean,
    appearance?: PieceAppearance,
  ): OffsideLine[] {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, view.widthPx, view.heightPx);
    const lines =
      options.offsideLine || options.highlightOffside
        ? shownOffsideLines(
            offsideLines(pieces, pitch, homeAttacksRight, includeOutside),
            options.offsideTarget,
          )
        : [];
    if (
      options.territory &&
      (this.lastPieces !== pieces ||
        this.lastPitch !== pitch ||
        this.lastIncludeGk !== options.includeGk ||
        this.lastIncludeOutside !== includeOutside)
    ) {
      this.cells = voronoiCells(
        overlayPlayers(pieces, pitch, includeOutside),
        pitch.lengthM,
        pitch.widthM,
        options.includeGk,
      );
      this.lastPieces = pieces;
      this.lastPitch = pitch;
      this.lastIncludeGk = options.includeGk;
      this.lastIncludeOutside = includeOutside;
    }
    ctx.save();
    const clip = screenBounds(view);
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.width, clip.height);
    ctx.clip();
    ctx.translate(view.originX, view.originY);
    if (view.rotated) {
      ctx.translate(pitch.widthM * view.scale, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.scale(view.scale, view.scale);
    ctx.beginPath();
    ctx.rect(0, 0, pitch.lengthM, pitch.widthM);
    ctx.clip();
    ctx.lineWidth = 1.5 / view.scale;
    ctx.strokeStyle = '#ffffffaa';
    ctx.setLineDash([5 / view.scale, 5 / view.scale]);
    for (const line of zoneLines(pitch.lengthM, pitch.widthM, options.zones)) {
      ctx.beginPath();
      ctx.moveTo(line.start.x, line.start.y);
      ctx.lineTo(line.end.x, line.end.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (options.territory)
      for (const cell of this.cells) {
        ctx.beginPath();
        cell.polygon.forEach((p, i) => {
          if (!i) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
        ctx.fillStyle =
          cell.teams.length > 1
            ? '#eeeef530'
            : cell.teams[0] === 'HOME'
              ? (appearance?.homeColor ?? '#4185ff') + '38'
              : (appearance?.awayColor ?? '#ff6d6d') + '38';
        ctx.fill();
        ctx.lineWidth = 1 / view.scale;
        ctx.strokeStyle = '#ffffff55';
        ctx.stroke();
      }
    if (options.coverCircles)
      for (const circle of coverCircles(pieces, options.coverRadiusM)) {
        ctx.beginPath();
        ctx.arc(circle.x, circle.y, circle.radiusM, 0, Math.PI * 2);
        ctx.fillStyle =
          (circle.teamId === 'HOME'
            ? (appearance?.homeColor ?? '#7db7ff')
            : (appearance?.awayColor ?? '#ff8585')) + '30';
        ctx.fill();
        ctx.strokeStyle = circle.teamId === 'HOME' ? '#a9d6ff' : '#ffc0b4';
        ctx.lineWidth = 1.3 / view.scale;
        ctx.setLineDash(
          circle.teamId === 'HOME' ? [] : [4 / view.scale, 3 / view.scale],
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }
    if (options.offsideLine)
      for (const line of lines) {
        ctx.beginPath();
        ctx.moveTo(line.x, 0);
        ctx.lineTo(line.x, pitch.widthM);
        ctx.strokeStyle = '#12372bcc';
        ctx.lineWidth = 5 / view.scale;
        ctx.stroke();
        ctx.strokeStyle = line.defendingTeam === 'HOME' ? '#70dfff' : '#ffd08a';
        ctx.lineWidth = 2.5 / view.scale;
        ctx.setLineDash(
          line.defendingTeam === 'HOME'
            ? [10 / view.scale, 4 / view.scale]
            : [3 / view.scale, 4 / view.scale],
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }
    ctx.restore();
    if (options.offsideLine) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.width, clip.height);
      ctx.clip();
      for (const line of lines) {
        const p = toScreen({ x: line.x, y: pitch.widthM / 2 }, view),
          label = t.lineNames[line.defendingTeam];
        ctx.font = '700 12px system-ui,sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const width = ctx.measureText(label).width + 12;
        ctx.fillStyle = '#12372be8';
        ctx.fillRect(p.x - width / 2, p.y - 10, width, 20);
        ctx.fillStyle = line.defendingTeam === 'HOME' ? '#b9efff' : '#ffe0b0';
        ctx.fillText(label, p.x, p.y);
      }
      ctx.restore();
    }
    return lines;
  }
}
export function drawOffsideMarkers(
  ctx: CanvasRenderingContext2D,
  pieces: readonly BoardPiece[],
  view: Viewport,
  lines: readonly OffsideLine[],
) {
  const ids = new Set(lines.flatMap((line) => line.offsideIds));
  ctx.save();
  const clip = screenBounds(view);
  ctx.beginPath();
  ctx.rect(clip.x, clip.y, clip.width, clip.height);
  ctx.clip();
  for (const piece of pieces) {
    if (!ids.has(piece.id) || !visiblePoint(piece, view)) continue;
    const p = toScreen(piece, view);
    ctx.beginPath();
    ctx.arc(p.x + 15, p.y - 15, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3b3';
    ctx.fill();
    ctx.strokeStyle = '#5c3500';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#5c3500';
    ctx.font = '900 16px system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.marker, p.x + 15, p.y - 14);
  }
  ctx.restore();
}
