import type { PlayerLabelMode } from '../domain/board/positions';
import type { BoardPiece, FormatId } from '../domain/board/model';
import type { Formation } from '../domain/board/formations';
export const boardJa = {
  quickLabels: '背番号・ポジション名を切り替える',
  quickOffside: 'オフサイドラインを表示',
  offsideBadge: '!',
  offsideStates: { OFF: 'オフ', LINE: 'オン', MARKERS: 'オン＋目印' },
  offsideStateLabel: 'オフサイドの表示状態',
  formationBar: '両チームのフォーメーション',
  title: 'サッカーボード',
  noSaveShort: '再読み込みで配置・書き込みは戻ります。',
  boardHelp: '操作のヒント',
  iconHelp:
    '歯車で人数・グラウンド、フィールドの下で配置、レイヤーで表示、パレットで色・太さを変えます。ボタンにマウスを重ねるか、Tabで選ぶと名前が出ます。',
  open: 'ボードを開く',
  homeScreen: 'ホーム',
  formats: {
    F8: '8人制',
    F7: '7人制',
    F6: '6人制',
    F5S: '5人制',
    F5: 'フットサル',
    F11: '11人制',
    F4: '4／3人制',
    CUSTOM: 'カスタム',
  } satisfies Record<FormatId, string>,
  formatLabel: '人数制',
  reset: '初期配置に戻す',
  resetShort: '並べ直す',
  resetConfirm:
    'このステップの両チームを、選んだフォーメーションの初期配置に戻しますか？',
  switchConfirm:
    'すべてのステップの人数制を変えますか？ 人数とグラウンドを合わせます。',
  noSave:
    'コマを動かし、線や図形を書けます。配置・書き込みは再読み込みで初期状態に戻ります。保存したフォーメーションは、この端末に残ります。',
  padLabel: '選手とボールを動かせるサッカーボード',
  keyboardHint:
    'Tab でコマを選び、矢印キーで移動。2本指で拡大・移動、マウスのホイールで拡大できます。',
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
    F11: 'ひろい グラウンドで 11にんずつ あそぶよ',
    F4: 'すくない にんずうでも ならびかたを かんがえよう',
    CUSTOM: 'グラウンドや にんずうを じゆうに かえられるよ',
  },
  canvasError: 'このブラウザではボードを表示できませんでした。',
  settings: '人数・配置・グラウンドの設定',
  settingsShort: '設定',
  closeSettings: 'ボードに戻る',
  zoomIn: '拡大する',
  zoomOut: '縮小する',
  plus: '＋',
  minus: '−',
  zoomLabel: '拡大率',
  fit: '表示を戻す',
  pan: 'ボードを動かす',
  panShort: '画面移動',
  teamCount: 'の人数',
  teamFormation: 'のフォーメーション',
  people: '人',
  includesGk: '人数はGKを含みます。',
  arrangedNote: '人数は全ステップ、配置は今のステップに反映します。',
  adapted: '人の配置を調整',
  diamond: 'ダイヤモンド（GK含む）',
  box: 'ボックス（GK含む）',
  triangle: 'トライアングル（GK含む）',
  positions: ['うしろ', 'まんなか', 'まえ'],
  positionsFour: ['うしろ', 'うしろの まんなか', 'まえの まんなか', 'まえ'],
  gkNote: '（ほかにGKが1人）',
  shapeDescription: 'GKもいれて、形に合わせてならぶよ。',
  savedDescription: '自分で保存した配置だよ。',
  saveName: '保存する配置の名前',
  saveFormation: 'このチームの配置を保存',
  saving: '保存中…',
  saved: '配置をこの端末に保存しました。',
  saveInvalid:
    '名前を入力し、保存するチームのコマをグラウンド内に置いてください。',
  saveError:
    '配置を保存できませんでした。端末の保存設定や空き容量を確認してください。',
  loadError: '保存した配置を読み込めませんでした。',
  skippedData: '読み込めない保存データがありました。',
  loading: '保存した配置を読み込み中…',
  deleteFormation: '選んだ保存配置を削除',
  deleteConfirm: 'この保存配置を端末から削除しますか？',
  deleted: '保存配置を削除しました。',
  pitchSettings: 'グラウンドとルール',
  length: '縦の長さ（m）',
  width: '横の長さ（m）',
  goalWidth: 'ゴールの幅（m）',
  goalHeight: 'ゴールの高さ（m）',
  lineBase: 'ラインの土台',
  lineBases: {
    EIGHT: '8人制と同じ',
    SCALED_EIGHT: '8人制を縮めたもの',
    ELEVEN: '11人制と同じ',
    FUTSAL: 'フットサルと同じ',
  },
  offsideSetting: 'オフサイドを使う',
  futsalOffside: 'フットサルのオフサイドは「なし」です。',
  applyPitch: 'グラウンドに反映する',
  pitchApplied: 'グラウンドを変更しました。コマの位置は比率で合わせています。',
  pitchInvalid:
    '寸法を確認してください。ラインが収まらない場合は、土台を「8人制を縮めたもの」に変えるか、グラウンドを広げてください。',
  pitchNote:
    '寸法を変えても、各コマの位置はグラウンドに対する比率で保ちます。大会のルールを確認して設定してください。',
  viewLabel: '表示する範囲',
  views: {
    FULL: '全面',
    HALF_ATTACK: 'ハーフ（攻撃側）',
    HALF_DEFENSE: 'ハーフ（守備側）',
  },
  directionLabel: 'あおチームの攻める向き',
  directionRight: '左から右',
  directionLeft: '右から左',
  flip: '攻める向きを反転する',
} as const;
export function playerText(piece: BoardPiece, mode: PlayerLabelMode): string {
  return mode === 'POSITION'
    ? (piece.position ?? piece.role ?? piece.label)
    : piece.label;
}
export function pieceLabel(
  piece: BoardPiece,
  mode: PlayerLabelMode = 'NUMBER',
): string {
  if (piece.kind === 'BALL') return boardJa.ball;
  return (
    (piece.teamId === 'HOME' ? boardJa.home : boardJa.away) +
    ' ' +
    piece.label +
    boardJa.number +
    (mode === 'POSITION' ? '（' + playerText(piece, mode) + '）' : '') +
    (piece.role === 'GK' ? '（' + boardJa.goalkeeper + '）' : '')
  );
}
export function formationLabel(formation: Formation, count: number): string {
  const name =
    'formatId' in formation
      ? formation.name
      : formation.name === 'DIAMOND'
        ? boardJa.diamond
        : formation.name === 'BOX'
          ? boardJa.box
          : formation.name === 'TRIANGLE'
            ? boardJa.triangle
            : formation.name;
  return (
    name +
    (formation.points.length === count
      ? ''
      : '（' + formation.points.length + boardJa.adapted + '）')
  );
}
export function formationDescription(formation: Formation): string {
  if ('formatId' in formation) return boardJa.savedDescription;
  if (['DIAMOND', 'BOX', 'TRIANGLE'].includes(formation.name))
    return boardJa.shapeDescription;
  const labels =
    formation.rows.length === 4
      ? boardJa.positionsFour
      : formation.rows.length === 2
        ? [boardJa.positions[0], boardJa.positions[2]]
        : formation.rows.length === 1
          ? [boardJa.positions[2]]
          : boardJa.positions;
  return (
    formation.rows
      .map((count, i) => labels[i] + count + boardJa.people)
      .join('、') + boardJa.gkNote
  );
}
