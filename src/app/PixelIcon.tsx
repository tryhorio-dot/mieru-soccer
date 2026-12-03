// ホームのカードに そえる、小さな ドット絵のアイコン（選手のドット絵と 見た目を そろえる）。
const palette: Record<string, string> = {
  k: '#182b22', // ふちどり
  w: '#ffffff',
  b: '#2b2b2b',
  o: '#f07a1a',
  g: '#2e8b57',
  u: '#2f6fd6',
  r: '#d64545',
};
const icons = {
  ball: [
    '....kkkk....',
    '..kkwwwwkk..',
    '.kwwwbbwwwk.',
    '.kwwbbbbwwk.',
    'kwwwwbbwwwwk',
    'kbwwwwwwwwbk',
    'kbbwwwwwwbbk',
    'kbwwwbbwwwbk',
    '.kwwbbbbwwk.',
    '.kwwwbbwwwk.',
    '..kkwwwwkk..',
    '....kkkk....',
  ],
  cone: [
    '.....kk.....',
    '....kook....',
    '....kook....',
    '...kwwwwk...',
    '...kooook...',
    '..kooooook..',
    '..kwwwwwwk..',
    '.kooooooook.',
    '.kooooooook.',
    'kkkkkkkkkkkk',
    'kooooooooook',
    'kkkkkkkkkkkk',
  ],
  board: [
    'kkkkkkkkkkkk',
    'kgggggwggggk',
    'kguggwwwgrgk',
    'kgggwgwgwggk',
    'kgugggwgggrk',
    'kgggwgwgwggk',
    'kguggwwwgrgk',
    'kgggggwggggk',
    'kkkkkkkkkkkk',
  ],
} as const;
export type PixelIconName = keyof typeof icons;

export function PixelIcon({ name }: { name: PixelIconName }) {
  const rows = icons[name];
  return (
    <svg
      className="pixel-icon"
      viewBox={'0 0 12 ' + rows.length}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rows.flatMap((row, y) =>
        [...row].map((c, x) =>
          c === '.' ? null : (
            <rect
              key={x + ':' + y}
              x={x}
              y={y}
              width={1}
              height={1}
              fill={palette[c]}
            />
          ),
        ),
      )}
    </svg>
  );
}
