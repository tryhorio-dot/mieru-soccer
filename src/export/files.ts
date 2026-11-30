import { portableBoard } from '../domain/workspace/document';
import { maxFileBytes, parseBoards } from '../domain/workspace/schema';
import type { BoardDocument } from '../domain/workspace/document';
export async function makeShareLink(
  board: BoardDocument,
): Promise<string | null> {
  const bytes = new TextEncoder().encode(JSON.stringify(portableBoard(board)));
  const compressed = typeof CompressionStream !== 'undefined';
  const data = compressed
    ? new Uint8Array(
        await new Response(
          new Blob([bytes])
            .stream()
            .pipeThrough(new CompressionStream('deflate')),
        ).arrayBuffer(),
      )
    : bytes;
  let binary = '';
  for (let i = 0; i < data.length; i += 16384)
    binary += String.fromCharCode(...data.subarray(i, i + 16384));
  const base64 = btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  const url =
    location.origin +
    import.meta.env.BASE_URL +
    '#share=' +
    (compressed ? 'd.' : 'j.') +
    base64;
  return url.length <= 8000 ? url : null;
}
export async function readShareHash(
  hash: string,
): Promise<BoardDocument | null> {
  if (hash.length > 8000 || !/^#share=[dj]\.[A-Za-z0-9_-]+$/.test(hash))
    return null;
  try {
    const [mode, encoded] = hash.slice(7).split('.');
    const text = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
    let data: Uint8Array = bytes;
    if (mode === 'd') {
      const reader = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream('deflate'))
        .getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maxFileBytes) {
          await reader.cancel();
          return null;
        }
        chunks.push(part.value);
      }
      data = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.length;
      }
    }
    const parsed = parseBoards(
      new TextDecoder('utf-8', { fatal: true }).decode(data),
    );
    return parsed?.length === 1 ? parsed[0] : null;
  } catch {
    return null;
  }
}
export function downloadFile(file: File) {
  const url = URL.createObjectURL(file),
    a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function safeFileName(name: string): string {
  return (
    Array.from(name, (c) => (c.charCodeAt(0) < 32 ? '_' : c))
      .join('')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 60) || 'board'
  );
}
