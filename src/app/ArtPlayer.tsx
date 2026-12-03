import { useEffect, useRef } from 'react';
import type { BoardPiece } from '../domain/board/model';
import { defaultAppearance } from '../domain/board/model';
import {
  drawPixelPlayer,
  spriteHeight,
  spriteWidth,
} from '../board/render/pixel-players';

// ホームの飾りのグラウンドに立つ、ゲームと同じドット絵の選手（1人）。
// 小さな絵を1回だけ描き、CSS で拡大する（image-rendering: pixelated）。
const px = 4; // 1マス（設定「大」と同じ）
const pad = 4; // 足もとの影が はみ出さない よゆう
export const artWidth = spriteWidth * px + pad * 4;
export const artHeight = spriteHeight * px + pad * 4;

export function ArtPlayer({
  id,
  team,
  className,
}: {
  id: string;
  team: 'HOME' | 'AWAY';
  className: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const piece: BoardPiece = {
      id,
      kind: 'PLAYER',
      teamId: team,
      label: '',
      x: 0,
      y: 0,
    };
    ctx.clearRect(0, 0, artWidth, artHeight);
    // scale は 1m あたりの px。大きくして、1マスを px（4）にする。
    drawPixelPlayer(
      ctx,
      piece,
      artWidth / 2,
      artHeight - pad * 2,
      { ...defaultAppearance, size: 'L' },
      '',
      false,
      false,
      100,
    );
  }, [id, team]);
  return (
    <canvas
      ref={ref}
      className={'art-player ' + className}
      width={artWidth}
      height={artHeight}
      aria-hidden="true"
    />
  );
}
