import type { BoardSnapshot } from '../board/model';
export type BoardContent = Omit<
  BoardSnapshot,
  | 'selectedId'
  | 'selectedAnnotationId'
  | 'annotationUndoCount'
  | 'annotationRedoCount'
>;
export interface BoardDocument {
  schemaVersion: 1;
  kind: 'mieru-soccer-board';
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  content: BoardContent;
}
export interface BoardBackup {
  schemaVersion: 1;
  kind: 'mieru-soccer-backup';
  boards: BoardDocument[];
}
export function boardContent(snapshot: BoardSnapshot): BoardContent {
  return {
    steps: snapshot.steps,
    activeStepId: snapshot.activeStepId,
    sharedAnnotations: snapshot.sharedAnnotations,
    playback: snapshot.playback,
    pitch: snapshot.pitch,
    formatId: snapshot.formatId,
    appearance: snapshot.appearance,
    viewMode: snapshot.viewMode,
    homeAttacksRight: snapshot.homeAttacksRight,
    camera: snapshot.camera,
    counts: snapshot.counts,
    formationIds: snapshot.formationIds,
    savedFormations: snapshot.savedFormations,
    pieces: snapshot.pieces,
    annotations: snapshot.annotations,
    drawing: snapshot.drawing,
    overlays: snapshot.overlays,
  };
}
export function boardSnapshot(content: BoardContent): BoardSnapshot {
  return {
    ...content,
    selectedId: 'ball',
    selectedAnnotationId: null,
    annotationUndoCount: 0,
    annotationRedoCount: 0,
  };
}
export function portableBoard(board: BoardDocument): BoardDocument {
  const ids = new Set([
    ...Object.values(board.content.formationIds),
    ...board.content.steps.flatMap((step) => Object.values(step.formationIds)),
  ]);
  return {
    ...board,
    content: {
      ...board.content,
      savedFormations: board.content.savedFormations.filter((f) =>
        ids.has(f.id),
      ),
    },
  };
}
