import {
  defaultFormation,
  formationFor,
  formats,
  presets,
} from '../data/board';
import { initialPieces, movePiece } from '../domain/board/model';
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
      viewMode: 'FULL',
      homeAttacksRight: true,
      camera: initialCamera(pitch, 'FULL', true),
      counts: { HOME: pitch.players, AWAY: pitch.players },
      formationIds: { HOME: formation.id, AWAY: formation.id },
      savedFormations,
      pieces: initialPieces(pitch, formationFor(id)),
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
    this.update({ ...s, formationIds, savedFormations: formations });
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
      pieces: rescalePieces(s.pieces, s.pitch, pitch),
      camera: initialCamera(pitch, s.viewMode, s.homeAttacksRight),
    });
  }
  reset(id?: FormatId) {
    const s = this.snapshot;
    if (id) {
      this.update(this.initial(id, s.savedFormations));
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
