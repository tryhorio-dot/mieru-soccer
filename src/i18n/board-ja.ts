import type { BoardPiece, FormatId } from '../domain/board/model';
export const boardJa = {
  title: 'サッカーボード',
  open: 'ボードを開く',
  formats: {
    F8: '8人制',
    F7: '7人制',
    F6: '6人制',
    F5S: '5人制（屋外）',
    F5: 'フットサル',
  } satisfies Record<FormatId, string>,
  formatLabel: '人数制',
  reset: '初期配置に戻す',
  resetShort: '並べ直す',
  resetConfirm: 'いまの配置を初期配置に戻しますか？',
  switchConfirm: '人数制を変えて、コマを初期配置に戻しますか？',
  noSave:
    'コマをつかんで動かせます。配置は保存されず、再読み込みで元に戻ります。',
  padLabel: '選手とボールを動かせるサッカーボード',
  keyboardHint: 'キーボードでは Tab でコマを選び、矢印キーで動かせます。',
  home: 'あお',
  away: 'あか',
  ball: 'ボール',
  number: 'ばん',
  goalkeeper: 'ゴールキーパー',
  pitchSize: 'グラウンド',
  metres: 'm',
  goalSize: 'ゴール（幅 × 高さ）',
  fullPitch: '全面',
  offsideOn: 'オフサイドあり',
  offsideOff: 'オフサイドなし',
  ruleNotes: {
    F8: '8にんせいは なんかいでも こうたい できるよ',
    F7: 'たいかいによって ルールが かわるよ',
    F6: 'たいかいによって ルールが かわるよ',
    F5S: 'たいかいによって ルールが かわるよ',
    F5: 'フットサルには オフサイドが ないよ',
  },
  canvasError: 'このブラウザではボードを表示できませんでした。',
} as const;
export function pieceLabel(piece: BoardPiece): string {
  if (piece.kind === 'BALL') return boardJa.ball;
  return (
    (piece.teamId === 'HOME' ? boardJa.home : boardJa.away) +
    ' ' +
    piece.label +
    boardJa.number +
    (piece.role === 'GK' ? '（' + boardJa.goalkeeper + '）' : '')
  );
}
