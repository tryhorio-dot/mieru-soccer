import { formationFor, formats } from '../data/board';
import { initialPieces, movePiece } from '../domain/board/model';
import type { BoardSnapshot, FormatId, Point } from '../domain/board/model';
export class BoardStore {
  private snapshot: BoardSnapshot;
  private listeners = new Set<() => void>();
  constructor(id: FormatId = 'F8') {
    this.snapshot = {
      formatId: id,
      pieces: initialPieces(formats[id], formationFor(id)),
      selectedId: 'ball',
    };
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(snapshot: BoardSnapshot) {
    this.snapshot = snapshot;
    this.listeners.forEach((listener) => listener());
  }
  select(id: string) {
    if (
      this.snapshot.selectedId !== id &&
      this.snapshot.pieces.some((piece) => piece.id === id)
    )
      this.update({ ...this.snapshot, selectedId: id });
  }
  move(id: string, point: Point) {
    this.update({
      ...this.snapshot,
      pieces: movePiece(this.snapshot.pieces, id, point),
      selectedId: id,
    });
  }
  reset(id: FormatId = this.snapshot.formatId) {
    this.update({
      formatId: id,
      pieces: initialPieces(formats[id], formationFor(id)),
      selectedId: 'ball',
    });
  }
}
