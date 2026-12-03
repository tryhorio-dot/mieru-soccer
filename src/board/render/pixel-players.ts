import type { BoardPiece, PieceAppearance } from '../../domain/board/model';

// ドット絵の選手（ブロック状のオリジナルの子ども選手）。特定の製品やキャラクターには似せない。
// 12×16 マスの絵を、立っている位置（足もと）に合わせて描く。男子・女子と髪型・肌・髪の色は、
// 選手の id から決める（同じ選手は いつも同じ見た目。男子・女子は ほぼ半々）。

// 記号：. 透明 / O 輪郭 / H 髪 / S 肌 / E 目 / M 口 / J ユニフォーム / D ユニフォームの影
//       N 胸の白 / P パンツ / K くつ下 / B くつ
const HEAD = {
  short: [
    '....OOOO....',
    '..OOHHHHOO..',
    '..OHHHHHHO..',
    '..OHHSSHHO..',
    '..OSSSSSSO..',
    '..OSESSESO..',
    '..OSSSSSSO..',
    '..OSSMMSSO..',
    '...OSSSSO...',
  ],
  spiky: [
    '..O.O.OO.O..',
    '..OHOHHOHO..',
    '..OHHHHHHO..',
    '..OHHHHHHO..',
    '..OSSSSSSO..',
    '..OSESSESO..',
    '..OSSSSSSO..',
    '..OSSMMSSO..',
    '...OSSSSO...',
  ],
  buzz: [
    '............',
    '...OOOOOO...',
    '..OHHHHHHO..',
    '..OSSSSSSO..',
    '..OSSSSSSO..',
    '..OSESSESO..',
    '..OSSSSSSO..',
    '..OSSMMSSO..',
    '...OSSSSO...',
  ],
  long: [
    '....OOOO....',
    '..OOHHHHOO..',
    '.OHHHHHHHHO.',
    '.OHHSSSSHHO.',
    '.OHSSSSSSHO.',
    '.OHSESSESHO.',
    '.OHSSSSSSHO.',
    '.OHSSMMSSHO.',
    '.OHHSSSSHHO.',
  ],
  pigtails: [
    '....OOOO....',
    '..OOHHHHOO..',
    'OOOHHHHHHOOO',
    'OHOHHSSHHOHO',
    'OHOSSSSSSOHO',
    '.O.SESSESO.O',
    '..OSSSSSSO..',
    '..OSSMMSSO..',
    '...OSSSSO...',
  ],
  ponytail: [
    '....OOOO....',
    '..OOHHHHOOO.',
    '..OHHHHHHOHO',
    '..OHHHSSHOHO',
    '..OSSSSSSOHO',
    '..OSESSESO.O',
    '..OSSSSSSO..',
    '..OSSMMSSO..',
    '...OSSSSO...',
  ],
} as const;
type Hair = keyof typeof HEAD;
const BODY = [
  '.OOJJJJJJOO.',
  'OJJJJNNJJJJO',
  'OJDJJNNJJDJO',
  'OSOJJJJJJOSO',
  '.O.OPPPPO.O.',
  '...OPPOPPO..',
  '...OKKOKKO..',
  '...OBBOBBO..',
];
// 女子のロングは、肩に髪が かかる。
const BODY_LONG = [
  '.OHJJJJJJHO.',
  'OJHJJNNJJHJO',
  'OJDJJNNJJDJO',
  'OSOJJJJJJOSO',
  '.O.OPPPPO.O.',
  '...OPPOPPO..',
  '...OKKOKKO..',
  '...OBBOBBO..',
];
export const spriteWidth = 12;
export const spriteHeight = HEAD.short.length + BODY.length; // 17

const SKIN = ['#f6d2ae', '#e0ab7c', '#b67a4d', '#8a5634'];
const HAIR = ['#1f1611', '#3e2615', '#2a2a2a', '#6e4220', '#a0662c'];
// 髪と肌の色が近いと顔が髪にとけこむので、濃い肌には 黒・こげ茶だけを使う。
const hairFor = (skin: number, n: number) =>
  skin >= 2 ? n % 3 : n % HAIR.length;

export interface Look {
  hair: Hair;
  hairColor: number;
  skin: number;
}
// id から見た目を決める（FNV-1a）。
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function lookOf(id: string): Look {
  const h = hash(id);
  const girl = (h & 1) === 1;
  const styles: Hair[] = girl
    ? ['long', 'pigtails', 'ponytail']
    : ['short', 'spiky', 'buzz'];
  const skin = (h >>> 6) % SKIN.length;
  return {
    hair: styles[(h >>> 1) % 3],
    hairColor: hairFor(skin, h >>> 3),
    skin,
  };
}

// 色を暗くする（ユニフォームの影）。
function darker(hex: string, k = 0.75): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) =>
    Math.round(v * k)
      .toString(16)
      .padStart(2, '0');
  return '#' + c((n >> 16) & 255) + c((n >> 8) & 255) + c(n & 255);
}

export function kitColor(piece: BoardPiece, a: PieceAppearance): string {
  return piece.role === 'GK'
    ? piece.teamId === 'HOME'
      ? a.homeGkColor
      : a.awayGkColor
    : piece.teamId === 'HOME'
      ? a.homeColor
      : a.awayColor;
}

// 絵の高さ（m）。本物の子ども（1.4m ほど）より大きくして 見やすくするが、大きすぎると
// グラウンドが せまく見え、パスコースを ふさいでいるように見えてしまう。
// 横はばは この 0.7倍ほど（標準で 約2.5m。足が届く 1.5m の 2倍くらい）。
export const spriteHeightM = { S: 3.0, M: 3.6, L: 4.4 } as const;
// 1マスの大きさ（画面の px。小数もある）。グラウンドの大きさ（scale は 1m あたりの px）に合わせ、
// 絵の高さが spriteHeightM になるようにする。顔が分かるよう いちばん小さくて 1.4px（高さ 24px）、
// 大きい画面では コマの大きさの設定ごとの上限まで。
export const minPixel = 1.4;
export function pixelSize(
  size: PieceAppearance['size'],
  scale: number,
): number {
  const max = { S: 2, M: 3, L: 4 }[size];
  return Math.max(
    minPixel,
    Math.min(max, (spriteHeightM[size] * scale) / spriteHeight),
  );
}
// 絵の中心（つかむ所・光の輪）が、足もとから どれだけ上にあるか（画面の px）。
export function spriteLift(
  size: PieceAppearance['size'],
  scale: number,
): number {
  return (spriteHeight * pixelSize(size, scale)) / 2;
}

// 1人を、足もと (x, y) に描く。ctx は画面の px の座標。
export function drawPixelPlayer(
  ctx: CanvasRenderingContext2D,
  piece: BoardPiece,
  x: number,
  y: number,
  a: PieceAppearance,
  label: string,
  labels: boolean,
  highlight: boolean,
  scale: number,
) {
  const px = pixelSize(a.size, scale);
  const look = lookOf(piece.id);
  const rows = [
    ...HEAD[look.hair],
    ...(look.hair === 'long' ? BODY_LONG : BODY),
  ];
  const kit = kitColor(piece, a);
  // パンツは、あおは白、そのほかは こん色（チームの見分けを助ける）。
  const color: Record<string, string> = {
    O: '#1b1b1b',
    H: HAIR[look.hairColor],
    S: SKIN[look.skin],
    E: '#1b1b1b',
    M: '#b0453b',
    J: kit,
    D: darker(kit),
    N: '#ffffff',
    P: piece.teamId === 'HOME' && piece.role !== 'GK' ? '#ffffff' : '#1f2b38',
    K: kit,
    B: '#1b1b1b',
  };
  // 足もとの影（ふちはチームの色）：立っている位置と チームが すぐ分かる。
  const rx = spriteWidth * px * 0.55,
    ry = rx * 0.38;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = highlight ? '#ffffff' : kit;
  ctx.lineWidth = highlight ? 3 : 2;
  ctx.stroke();
  // マスの ふちを 端末の画素に そろえる（小数の大きさでも、すきまや にじみが出ないように）。
  const k = ctx.getTransform().a || 1;
  const snap = (v: number) => Math.round(v * k) / k;
  const x0 = x - (spriteWidth * px) / 2,
    y0 = y - rows.length * px + px;
  for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < spriteWidth; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = color[ch];
      const left = snap(x0 + c * px),
        top = snap(y0 + r * px);
      ctx.fillRect(
        left,
        top,
        snap(x0 + (c + 1) * px) - left,
        snap(y0 + (r + 1) * px) - top,
      );
    }
  // 背番号：足もとの小さな札。
  if (labels && label) {
    const fs = Math.max(9, Math.round(px * 3.4));
    ctx.font = '800 ' + fs + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = Math.max(fs * 1.3, ctx.measureText(label).width + fs * 0.6),
      h = fs * 1.2,
      top = y + ry + 1;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = darker(kit, 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, top, w, h, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#12372b';
    ctx.fillText(label, x, top + h / 2 + 0.5);
  }
  ctx.restore();
}
