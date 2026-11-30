import { initialCoverRadiusM } from '../data/overlay-defaults';
import { defaultOverlays } from '../domain/board/overlays';
import type { OverlayOptions } from '../domain/board/overlays';
import { drawingDefaults, mapAnnotation } from '../domain/board/annotations';
import type { Annotation, DrawingOptions } from '../domain/board/annotations';
import {
  defaultFormation,
  formationFor,
  formats,
  presets,
} from '../data/board';
import {
  defaultAppearance,
  initialPieces,
  movePiece,
} from '../domain/board/model';
import {
  arrangeTeam,
  nearestFormations,
  rescalePieces,
} from '../domain/board/formations';
import type { Formation, SavedFormation } from '../domain/board/formations';
import { initialCamera } from '../domain/board/navigation';
import type {
  BoardSnapshot,
  Camera,
  FormatId,
  PitchFormat,
  PitchView,
  Point,
  TeamId,
} from '../domain/board/model';
export class BoardStore {
  private snapshot: BoardSnapshot;
  private listeners = new Set<() => void>();
  setOverlays(patch: Partial<OverlayOptions>) {
    const overlays = { ...this.snapshot.overlays, ...patch };
    // 表示パネルからも、オフ／ライン／ライン＋目印の3状態に揃える。
    if (patch.offsideLine === false) overlays.highlightOffside = false;
    else if (patch.highlightOffside === true) overlays.offsideLine = true;
    if (!Number.isFinite(overlays.coverRadiusM) || overlays.coverRadiusM <= 0)
      return;
    this.update({ ...this.snapshot, overlays });
  }
  setCoverRadius(id: string, radiusM: number | null) {
    if (radiusM !== null && (!Number.isFinite(radiusM) || radiusM <= 0)) return;
    this.update({
      ...this.snapshot,
      pieces: this.snapshot.pieces.map((p) =>
        p.id === id && p.kind === 'PLAYER'
          ? { ...p, coverRadiusM: radiusM ?? undefined }
          : p,
      ),
    });
  }
  private past: BoardSnapshot[] = [];
  private future: BoardSnapshot[] = [];
  setDrawing(patch: Partial<DrawingOptions>) {
    this.update(
      {
        ...this.snapshot,
        drawing: { ...this.snapshot.drawing, ...patch },
      },
      patch.visible !== undefined ||
        patch.legend !== undefined ||
        patch.side !== undefined,
    );
  }
  selectAnnotation(id: string | null) {
    this.update(
      {
        ...this.snapshot,
        selectedAnnotationId: id,
        selectedId: id ? '' : this.snapshot.selectedId,
      },
      false,
    );
  }
  setAnnotations(
    annotations: readonly Annotation[],
    selectedAnnotationId: string | null = null,
  ) {
    const s = this.snapshot;
    if (annotations === s.annotations) return;
    this.update({
      ...s,
      annotations,
      selectedAnnotationId,
      selectedId: selectedAnnotationId ? '' : s.selectedId,
    });
  }
  editAnnotation(annotation: Annotation) {
    this.setAnnotations(
      this.snapshot.annotations.map((a) =>
        a.id === annotation.id ? annotation : a,
      ),
      annotation.id,
    );
  }
  deleteAnnotation() {
    const s = this.snapshot;
    if (s.selectedAnnotationId)
      this.setAnnotations(
        s.annotations.filter((a) => a.id !== s.selectedAnnotationId),
      );
  }
  undoAnnotation(redo = false) {
    const from = redo ? this.future : this.past,
      to = redo ? this.past : this.future;
    const snapshot = from.pop();
    if (!snapshot) return;
    to.push(this.snapshot);
    this.update(
      { ...snapshot, savedFormations: this.snapshot.savedFormations },
      false,
    );
  }
  private transformInk(transform: (p: Point) => Point) {
    return this.snapshot.annotations.map((a) => mapAnnotation(a, transform));
  }
  replace(snapshot: BoardSnapshot) {
    this.past = [];
    this.future = [];
    this.update(
      { ...snapshot, selectedId: 'ball', selectedAnnotationId: null },
      false,
    );
  }
  create(id: FormatId = 'F8') {
    const before = this.snapshot;
    this.replace({
      ...this.initial(id, before.savedFormations),
      drawing: before.drawing,
      appearance: before.appearance,
    });
  }
  setAppearance(patch: Partial<BoardSnapshot['appearance']>) {
    this.update({
      ...this.snapshot,
      appearance: { ...this.snapshot.appearance, ...patch },
    });
  }
  constructor(id: FormatId = 'F8') {
    this.snapshot = this.initial(id, []);
  }
  private initial(
    id: FormatId,
    savedFormations: readonly SavedFormation[],
  ): BoardSnapshot {
    const pitch = formats[id],
      formation = defaultFormation(id);
    return {
      formatId: id,
      pitch,
      appearance: { ...defaultAppearance },
      viewMode: 'FULL',
      homeAttacksRight: true,
      camera: initialCamera(pitch, 'FULL', true),
      counts: { HOME: pitch.players, AWAY: pitch.players },
      formationIds: { HOME: formation.id, AWAY: formation.id },
      savedFormations,
      pieces: initialPieces(pitch, formationFor(id)),
      selectedId: 'ball',
      annotations: [],
      selectedAnnotationId: null,
      drawing: { ...drawingDefaults },
      annotationUndoCount: 0,
      annotationRedoCount: 0,
      overlays: defaultOverlays(initialCoverRadiusM),
    };
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(snapshot: BoardSnapshot, record = true) {
    if (record) {
      this.past = [...this.past, this.snapshot].slice(-100);
      this.future = [];
    }
    this.snapshot = {
      ...snapshot,
      annotationUndoCount: this.past.length,
      annotationRedoCount: this.future.length,
    };
    this.listeners.forEach((listener) => listener());
  }
  select(id: string) {
    if (
      this.snapshot.selectedId !== id &&
      this.snapshot.pieces.some((piece) => piece.id === id)
    )
      this.update(
        {
          ...this.snapshot,
          selectedId: id,
          selectedAnnotationId: null,
        },
        false,
      );
  }
  move(id: string, point: Point) {
    this.update({
      ...this.snapshot,
      pieces: movePiece(this.snapshot.pieces, id, point),
      selectedId: id,
    });
  }
  setCamera(camera: Camera) {
    this.update({ ...this.snapshot, camera });
  }
  fitView() {
    const s = this.snapshot;
    this.setCamera(initialCamera(s.pitch, s.viewMode, s.homeAttacksRight));
  }
  setView(viewMode: PitchView) {
    const s = this.snapshot;
    this.update({
      ...s,
      viewMode,
      camera: initialCamera(s.pitch, viewMode, s.homeAttacksRight),
    });
  }
  flipDirection() {
    const s = this.snapshot,
      homeAttacksRight = !s.homeAttacksRight;
    this.update({
      ...s,
      homeAttacksRight,
      annotations: this.transformInk((p) => ({
        x: s.pitch.lengthM - p.x,
        y: p.y,
      })),
      pieces: s.pieces.map((piece) => ({
        ...piece,
        x: s.pitch.lengthM - piece.x,
      })),
      camera: initialCamera(s.pitch, s.viewMode, homeAttacksRight),
    });
  }
  choices(team: TeamId): Formation[] {
    const s = this.snapshot;
    return nearestFormations(presets, s.counts[team], s.formatId).concat(
      s.savedFormations.filter(
        (formation) => formation.formatId === s.formatId,
      ),
    );
  }
  formation(id: string): Formation | undefined {
    return [...presets, ...this.snapshot.savedFormations].find(
      (formation) => formation.id === id,
    );
  }
  setFormation(team: TeamId, id: string) {
    const s = this.snapshot,
      formation = this.formation(id);
    if (!formation) return;
    this.update({
      ...s,
      formationIds: { ...s.formationIds, [team]: id },
      pieces: arrangeTeam(
        s.pieces,
        team,
        formation,
        s.counts[team],
        s.pitch,
        s.homeAttacksRight,
      ),
      selectedId: 'ball',
    });
  }
  setCount(team: TeamId, count: number) {
    if (!Number.isInteger(count) || count < 1 || count > 11) return;
    const s = this.snapshot,
      formation = nearestFormations(presets, count, s.formatId)[0];
    this.update({
      ...s,
      counts: { ...s.counts, [team]: count },
      formationIds: { ...s.formationIds, [team]: formation.id },
      pieces: arrangeTeam(
        s.pieces,
        team,
        formation,
        count,
        s.pitch,
        s.homeAttacksRight,
      ),
      selectedId: 'ball',
    });
  }
  setSaved(formations: readonly SavedFormation[]) {
    const s = this.snapshot,
      formationIds = { ...s.formationIds };
    for (const team of ['HOME', 'AWAY'] as const)
      if (![...presets, ...formations].some((f) => f.id === formationIds[team]))
        formationIds[team] = nearestFormations(
          presets,
          s.counts[team],
          s.formatId,
        )[0].id;
    this.update({ ...s, formationIds, savedFormations: formations }, false);
  }
  addSaved(formation: SavedFormation, team: TeamId, select = true) {
    const s = this.snapshot;
    this.update({
      ...s,
      savedFormations: [...s.savedFormations, formation],
      formationIds: select
        ? { ...s.formationIds, [team]: formation.id }
        : s.formationIds,
    });
  }
  removeSaved(id: string) {
    const s = this.snapshot,
      formationIds = { ...s.formationIds };
    for (const team of ['HOME', 'AWAY'] as const)
      if (formationIds[team] === id)
        formationIds[team] = nearestFormations(
          presets,
          s.counts[team],
          s.formatId,
        )[0].id;
    this.update({
      ...s,
      formationIds,
      savedFormations: s.savedFormations.filter(
        (formation) => formation.id !== id,
      ),
    });
  }
  setPitch(pitch: PitchFormat) {
    const s = this.snapshot;
    this.update({
      ...s,
      pitch,
      annotations: this.transformInk((p) => ({
        x: (p.x * pitch.lengthM) / s.pitch.lengthM,
        y: (p.y * pitch.widthM) / s.pitch.widthM,
      })),
      pieces: rescalePieces(s.pieces, s.pitch, pitch),
      camera: initialCamera(pitch, s.viewMode, s.homeAttacksRight),
    });
  }
  reset(id?: FormatId) {
    const s = this.snapshot;
    if (id) {
      const next = this.initial(id, s.savedFormations);
      const annotations = this.transformInk((p) => ({
        x: (p.x * next.pitch.lengthM) / s.pitch.lengthM,
        y: (p.y * next.pitch.widthM) / s.pitch.widthM,
      }));
      this.update({
        ...next,
        annotations,
        drawing: s.drawing,
        appearance: s.appearance,
        overlays: s.overlays,
      });
      return;
    }
    let pieces = s.pieces
      .filter((piece) => piece.kind === 'BALL')
      .map((piece) => ({
        ...piece,
        x: s.pitch.lengthM / 2,
        y: s.pitch.widthM / 2,
      }));
    for (const team of ['HOME', 'AWAY'] as const)
      pieces = [
        ...arrangeTeam(
          pieces.concat(s.pieces.filter((piece) => piece.teamId === team)),
          team,
          this.formation(s.formationIds[team]) ?? defaultFormation(s.formatId),
          s.counts[team],
          s.pitch,
          s.homeAttacksRight,
        ),
      ];
    this.update({
      ...s,
      pieces,
      selectedId: 'ball',
      camera: initialCamera(s.pitch, s.viewMode, s.homeAttacksRight),
    });
  }
}
