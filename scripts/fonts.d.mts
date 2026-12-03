export function appChars(dir?: string): Set<number>;
export function parseRange(r: string): [number, number][];
export function faces(
  css: string,
): { text: string; ranges: [number, number][] }[];
