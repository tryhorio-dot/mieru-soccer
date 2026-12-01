import {
  playbackDefaults,
  attachedAnnotations,
  transformScenes,
  validAttachments,
} from '../domain/board/steps';
import type { BoardStep, PlaybackSettings } from '../domain/board/steps';
import { initialCoverRadiusM } from '../data/overlay-defaults';
import { defaultOverlays, onPitch } from '../domain/board/overlays';
import type { OverlayOptions } from '../domain/board/overlays';
import { drawingDefaults } from '../domain/board/annotations';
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
import { arrangeTeam, nearestFormations } from '../domain/board/formations';
import type { Formation, SavedFormation } from '../domain/board/formations';
import { initialCamera } from '../domain/board/navigation';
import type {
  BoardSnapshot,
  BoardPiece,
  Camera,
  FormatId,
  PitchFormat,
  PitchView,
  Point,
  TeamId,
} from '../domain/board/model';
export class BoardStore {
  setQuizzes(quizzes: BoardSnapshot['quizzes']) {
    this.update({ ...this.snapshot, quizzes });
  }
  private snapshot: BoardSnapshot;
  private listeners = new Set<() => void>();
  setOverlays(patch: Partial<OverlayOptions>) {
    const overlays = { ...this.snapshot.overlays, ...patch };
    // 表示パネルからも、オフ／ライン／ライン＋目印の3状態に揃える。
    if (patch.offsideLine === false) overlays.highlightOffside = false;
    else if (patch.highlightOffside === true) overlays.offsideLine = true;
    if (
      !Number.isFinite(overlays.laneWidthM) ||
      overlays.laneWidthM < 0.1 ||
      overlays.laneWidthM > 10 ||
      !Number.isFinite(overlays.laneGrowth) ||
      overlays.laneGrowth < 0 ||
      overlays.laneGrowth > 1 ||
      !Number.isFinite(overlays.maxPassM) ||
      overlays.maxPassM < 1 ||
      overlays.maxPassM > 1000
    )
      return;
    if (!Number.isFinite(overlays.coverRadiusM) || overlays.coverRadiusM <= 0)
      return;
    this.update({ ...this.snapshot, overlays });
  }
  setPieceInfo(
    id: string,
    patch: Pick<Partial<BoardPiece>, 'isMe' | 'meName' | 'bubble'>,
  ) {
    this.update({
      ...this.snapshot,
      pieces: this.snapshot.pieces.map((p) =>
        p.id === id && p.kind === 'PLAYER' ? { ...p, ...patch } : p,
      ),
    });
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
    const savedFormations = this.snapshot.savedFormations;
    const steps = this.repairFormationIds(
      snapshot.steps,
      savedFormations,
      snapshot,
    );
    this.update(
      {
        ...snapshot,
        steps,
        formationIds: steps.find((step) => step.id === snapshot.activeStepId)!
          .formationIds,
        savedFormations,
      },
      false,
    );
  }
  private updateScenes(
    steps: readonly BoardStep[],
    patch: Partial<BoardSnapshot> = {},
    shared = this.snapshot.sharedAnnotations,
  ) {
    const active = steps.find(
      (step) => step.id === this.snapshot.activeStepId,
    )!;
    const normalized = steps.map((step) => ({
      ...step,
      annotations: validAttachments(step.annotations, step.pieces),
    }));
    const sharedAnnotations = validAttachments(shared, active.pieces);
    this.update({
      ...this.snapshot,
      ...patch,
      steps: normalized,
      sharedAnnotations,
      pieces: active.pieces,
      formationIds: active.formationIds,
      annotations: [
        ...normalized.find((step) => step.id === active.id)!.annotations,
        ...sharedAnnotations,
      ],
      selectedId: '',
      selectedAnnotationId: null,
    });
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
      formation = defaultFormation(id),
      pieces = initialPieces(pitch, formationFor(id)),
      formationIds = { HOME: formation.id, AWAY: formation.id };
    return {
      quizzes: [],
      steps: [
        {
          id: 'step-1',
          pieces,
          annotations: [],
          formationIds,
        },
      ],
      activeStepId: 'step-1',
      sharedAnnotations: [],
      playback: { ...playbackDefaults },
      formatId: id,
      pitch,
      appearance: { ...defaultAppearance },
      viewMode: 'FULL',
      homeAttacksRight: true,
      camera: initialCamera(pitch, 'FULL', true),
      counts: { HOME: pitch.players, AWAY: pitch.players },
      formationIds,
      savedFormations,
      pieces,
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
    if (
      snapshot.overlays.ownerId &&
      !snapshot.pieces.some(
        (p) =>
          p.id === snapshot.overlays.ownerId &&
          p.kind === 'PLAYER' &&
          onPitch(p, snapshot.pitch),
      )
    )
      snapshot = {
        ...snapshot,
        overlays: { ...snapshot.overlays, ownerId: null },
      };

    const sharedIds = new Set(snapshot.sharedAnnotations.map((a) => a.id));
    const annotations = attachedAnnotations(
      snapshot.annotations,
      snapshot.pieces,
    );
    const sharedAnnotations = annotations.filter((a) => sharedIds.has(a.id));
    const local = annotations.filter((a) => !sharedIds.has(a.id));
    const active = snapshot.steps.find(
      (step) => step.id === snapshot.activeStepId,
    );
    const changed =
      snapshot.pieces !== active?.pieces ||
      snapshot.annotations !== this.snapshot.annotations ||
      snapshot.formationIds !== active?.formationIds ||
      snapshot.sharedAnnotations !== this.snapshot.sharedAnnotations;
    if (changed)
      snapshot = {
        ...snapshot,
        annotations,
        sharedAnnotations,
        steps: snapshot.steps.map((step) =>
          step.id === snapshot.activeStepId
            ? {
                ...step,
                pieces: snapshot.pieces,
                annotations: local,
                formationIds: snapshot.formationIds,
              }
            : step,
        ),
      };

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
  selectStep(id: string) {
    const s = this.snapshot,
      step = s.steps.find((step) => step.id === id);
    if (!step || id === s.activeStepId) return;
    this.update(
      {
        ...s,
        activeStepId: id,
        pieces: step.pieces,
        annotations: [...step.annotations, ...s.sharedAnnotations],
        formationIds: step.formationIds,
        selectedId: '',
        selectedAnnotationId: null,
      },
      false,
    );
  }
  duplicateStep() {
    const s = this.snapshot;
    if (s.steps.length >= 300) return;
    const index = s.steps.findIndex((step) => step.id === s.activeStepId);
    const step = { ...s.steps[index], id: 'step-' + crypto.randomUUID() };
    this.update({
      ...s,
      steps: [
        ...s.steps.slice(0, index + 1),
        step,
        ...s.steps.slice(index + 1),
      ],
      activeStepId: step.id,
      selectedId: '',
      selectedAnnotationId: null,
    });
  }
  removeStep() {
    const s = this.snapshot;
    if (s.steps.length <= 1) return;
    const index = s.steps.findIndex((step) => step.id === s.activeStepId);
    const steps = s.steps.filter((step) => step.id !== s.activeStepId),
      step = steps[Math.min(index, steps.length - 1)];
    this.update({
      ...s,
      steps,
      activeStepId: step.id,
      pieces: step.pieces,
      annotations: [...step.annotations, ...s.sharedAnnotations],
      formationIds: step.formationIds,
      selectedId: '',
      selectedAnnotationId: null,
    });
  }
  reorderStep(delta: number) {
    const s = this.snapshot,
      index = s.steps.findIndex((step) => step.id === s.activeStepId),
      next = index + delta;
    if (next < 0 || next >= s.steps.length) return;
    const steps = [...s.steps];
    [steps[index], steps[next]] = [steps[next], steps[index]];
    this.update({ ...s, steps });
  }
  setPlayback(patch: Partial<PlaybackSettings>) {
    this.update({
      ...this.snapshot,
      playback: { ...this.snapshot.playback, ...patch },
    });
  }
  shareAnnotation(id: string, shared: boolean) {
    const s = this.snapshot,
      annotation = s.annotations.find((a) => a.id === id);
    if (!annotation) return;
    this.update({
      ...s,
      sharedAnnotations: shared
        ? [...s.sharedAnnotations.filter((a) => a.id !== id), annotation]
        : s.sharedAnnotations.filter((a) => a.id !== id),
      steps: s.steps.map((step) => ({
        ...step,
        annotations: step.annotations.filter((a) => a.id !== id),
      })),
    });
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
    const scene = transformScenes(
      s.steps,
      s.sharedAnnotations,
      s.pitch,
      s.pitch,
      true,
    );
    this.updateScenes(
      scene.steps,
      {
        homeAttacksRight,
        camera: initialCamera(s.pitch, s.viewMode, homeAttacksRight),
      },
      scene.shared,
    );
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
    const steps = s.steps.map((step) => ({
      ...step,
      formationIds: { ...step.formationIds, [team]: formation.id },
      pieces: arrangeTeam(
        step.pieces,
        team,
        formation,
        count,
        s.pitch,
        s.homeAttacksRight,
      ),
    }));
    this.updateScenes(steps, { counts: { ...s.counts, [team]: count } });
  }
  private repairFormationIds(
    steps: readonly BoardStep[],
    formations: readonly SavedFormation[],
    s = this.snapshot,
  ) {
    const available = [...presets, ...formations];
    return steps.map((step) => ({
      ...step,
      formationIds: Object.fromEntries(
        (['HOME', 'AWAY'] as const).map((team) => [
          team,
          available.some((f) => f.id === step.formationIds[team])
            ? step.formationIds[team]
            : nearestFormations(presets, s.counts[team], s.formatId)[0].id,
        ]),
      ) as Record<TeamId, string>,
    }));
  }
  setSaved(formations: readonly SavedFormation[]) {
    const s = this.snapshot,
      steps = this.repairFormationIds(s.steps, formations);
    this.update(
      {
        ...s,
        steps,
        formationIds: steps.find((step) => step.id === s.activeStepId)!
          .formationIds,
        savedFormations: formations,
      },
      false,
    );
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
      savedFormations = s.savedFormations.filter(
        (formation) => formation.id !== id,
      );
    const steps = this.repairFormationIds(s.steps, savedFormations);
    this.updateScenes(steps, { savedFormations });
  }
  setPitch(pitch: PitchFormat) {
    const s = this.snapshot,
      scene = transformScenes(s.steps, s.sharedAnnotations, s.pitch, pitch);
    this.updateScenes(
      scene.steps,
      { pitch, camera: initialCamera(pitch, s.viewMode, s.homeAttacksRight) },
      scene.shared,
    );
  }
  reset(id?: FormatId) {
    const s = this.snapshot;
    if (id) {
      const pitch = formats[id],
        formation = defaultFormation(id);
      const scene = transformScenes(
        s.steps,
        s.sharedAnnotations,
        s.pitch,
        pitch,
      );
      const steps = scene.steps.map((step) => {
        // 残るコマの動きは比率で保ち、増えるコマだけを新しい配置へ置く。
        const previous = new Map(step.pieces.map((p) => [p.id, p]));
        let pieces: readonly BoardPiece[] = step.pieces;
        for (const team of ['HOME', 'AWAY'] as const)
          pieces = arrangeTeam(
            pieces,
            team,
            formation,
            pitch.players,
            pitch,
            s.homeAttacksRight,
          );
        return {
          ...step,
          formationIds: { HOME: formation.id, AWAY: formation.id },
          pieces: pieces.map((p) => {
            const old = previous.get(p.id);
            return old ? { ...p, x: old.x, y: old.y } : p;
          }),
        };
      });
      this.updateScenes(
        steps,
        {
          formatId: id,
          pitch,
          counts: { HOME: pitch.players, AWAY: pitch.players },
          camera: initialCamera(pitch, s.viewMode, s.homeAttacksRight),
        },
        scene.shared,
      );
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
