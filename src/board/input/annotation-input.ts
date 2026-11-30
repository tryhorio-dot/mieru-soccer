import {
  createAnnotation,
  hitsAnnotation,
  sweptAnnotation,
  translateAnnotation,
} from '../../domain/board/annotations';
import type {
  Annotation,
  DrawingOptions,
} from '../../domain/board/annotations';
import type { Point } from '../../domain/board/model';
import type { InkPoint } from '../../domain/pen';
import { isEraser } from '../../domain/pen';
import { toWorld } from '../../domain/board/viewport';
import type { Viewport } from '../../domain/board/viewport';
import { BoardStore } from '../store';

interface InkAction {
  id: number;
  pointerType: string;
  mode: 'draw' | 'move' | 'control' | 'erase' | 'polygon' | 'text';
  start: Point;
  last: Point;
  before: readonly Annotation[];
  draft?: Annotation;
  erased: Set<string>;
  options: DrawingOptions;
}
export class AnnotationInput {
  private active: InkAction | undefined;
  private polygon: Point[] = [];
  private polygonOptions: DrawingOptions | undefined;
  private predicted: InkPoint[] = [];
  private predictionTimer: ReturnType<typeof setTimeout> | undefined;
  private lastPenAt = -Infinity;
  private penNearby = false;
  private hover: { point: Point; eraser: boolean } | undefined;
  constructor(
    private store: BoardStore,
    private view: () => Viewport | undefined,
    private local: (e: { clientX: number; clientY: number }) => Point,
    private paint: () => void,
    private text: (point: Point) => void,
  ) {}
  track(event: PointerEvent) {
    if (event.pointerType !== 'pen') return;
    this.lastPenAt = performance.now();
    this.penNearby =
      event.type !== 'pointerup' &&
      event.type !== 'pointerleave' &&
      event.type !== 'pointercancel';
    const view = this.view();
    this.hover =
      view && this.penNearby
        ? {
            point: toWorld(this.local(event), view),
            eraser:
              isEraser(event.buttons) ||
              this.store.getSnapshot().drawing.tool === 'ERASER',
          }
        : undefined;
    if (this.active?.pointerType === 'touch') this.cancel();
    this.paint();
  }
  blocked(event: PointerEvent): boolean {
    return (
      event.pointerType === 'touch' &&
      (this.penNearby || performance.now() - this.lastPenAt < 500)
    );
  }
  private drawRequested(event: PointerEvent): boolean {
    const o = this.store.getSnapshot().drawing;
    return (
      (event.pointerType === 'pen' && isEraser(event.buttons)) ||
      (o.tool !== 'MOVE' && (event.pointerType === 'pen' || o.fingerDraw))
    );
  }
  down(event: PointerEvent, point: Point, pieceHit: boolean): boolean {
    const s = this.store.getSnapshot(),
      o = s.drawing,
      v = this.view();
    if (!v || this.blocked(event)) return true;
    const drawing = this.drawRequested(event);
    const base: InkAction = {
      id: event.pointerId,
      pointerType: event.pointerType,
      mode: 'draw',
      start: point,
      last: point,
      before: s.annotations,
      erased: new Set(),
      options: { ...o },
    };

    const selected = s.annotations.find((a) => a.id === s.selectedAnnotationId);
    if (
      !drawing &&
      o.visible &&
      selected?.type === 'arrow' &&
      selected.control &&
      Math.hypot(point.x - selected.control.x, point.y - selected.control.y) <=
        14 / v.scale
    ) {
      this.active = { ...base, mode: 'control', draft: selected };
      return true;
    }
    if (!drawing && pieceHit) return false;
    if (
      drawing &&
      event.pointerType === 'touch' &&
      Math.max(event.width, event.height) >= 64
    )
      return true;
    if (drawing) {
      if (!o.visible) return true;
      if (
        o.tool === 'ERASER' ||
        (event.pointerType === 'pen' && isEraser(event.buttons))
      ) {
        this.active = { ...base, mode: 'erase' };
        this.erase(point);
        return true;
      }
      if (o.tool === 'TEXT') {
        this.active = { ...base, mode: 'text' };
        return true;
      }
      if (o.tool === 'POLYGON') {
        this.active = { ...base, mode: 'polygon' };
        return true;
      }
      const id = 'ink-' + crypto.randomUUID();
      const draft: Annotation | null =
        o.tool === 'FREEHAND'
          ? {
              id,
              type: 'freehand',
              color: o.color,
              widthM: o.widthM,
              pressure: o.pressure,
              points: [this.sample(event, point)],
            }
          : createAnnotation(id, o, point, point);
      if (draft) this.active = { ...base, draft };
      this.store.selectAnnotation(null);
      this.paint();
      return true;
    }
    if (!o.visible) return false;
    const hit = [...s.annotations]
      .reverse()
      .find((a) => hitsAnnotation(a, point, 12 / v.scale));
    if (!hit) {
      this.store.selectAnnotation(null);
      return false;
    }
    this.store.selectAnnotation(hit.id);
    this.active = { ...base, mode: 'move', draft: hit };
    this.paint();
    return true;
  }
  private sample(event: PointerEvent, point: Point): InkPoint {
    return {
      ...point,
      pressure:
        event.pointerType === 'pen' && event.pressure > 0
          ? Math.min(1, event.pressure)
          : 0.5,
    };
  }
  private erase(point: Point) {
    const a = this.active,
      v = this.view();
    if (!a || !v) return;
    for (const item of a.before)
      if (sweptAnnotation(item, a.last, point, 12 / v.scale))
        a.erased.add(item.id);
    a.last = point;
  }
  move(event: PointerEvent): boolean {
    const a = this.active,
      v = this.view();
    if (!a || a.id !== event.pointerId || !v) return false;
    if (this.blocked(event)) {
      this.cancel();
      return true;
    }
    if (
      event.pointerType === 'touch' &&
      Math.max(event.width, event.height) >= 64
    )
      return true;
    const point = toWorld(this.local(event), v);
    if (a.mode === 'erase') this.erase(point);
    else if (a.mode === 'control' && a.draft?.type === 'arrow')
      a.draft = { ...a.draft, control: point };
    else if (a.mode === 'move') {
      const original = a.before.find((item) => item.id === a.draft?.id);
      if (original)
        a.draft = translateAnnotation(original, {
          x: point.x - a.start.x,
          y: point.y - a.start.y,
        });
    } else if (a.mode === 'draw') {
      if (a.draft?.type === 'freehand') {
        let events: PointerEvent[] = [];
        try {
          events = event.getCoalescedEvents?.() ?? [];
        } catch {
          /* 未対応時は通常の入力を使う */
        }
        const points = [...a.draft.points];
        for (const e of [...events, event]) {
          if (
            event.pointerType === 'touch' &&
            Math.max(e.width, e.height) >= 64
          )
            continue;
          const p = toWorld(this.local(e), v),
            last = points.at(-1);
          if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.01)
            points.push(
              this.sample(event.pointerType === 'pen' ? e : event, p),
            );
        }
        a.draft = { ...a.draft, points };
        this.clearPredictions();
        let predicted: PointerEvent[] = [];
        try {
          predicted = event.getPredictedEvents?.() ?? [];
        } catch {
          /* 予測がなくても確定入力だけで描く */
        }
        this.predicted = predicted
          .slice(0, 8)
          .map((e) => this.sample(event, toWorld(this.local(e), v)));
        if (this.predicted.length)
          this.predictionTimer = setTimeout(() => {
            this.predicted = [];
            this.paint();
          }, 50);
      } else if (a.draft)
        a.draft =
          createAnnotation(a.draft.id, a.options, a.start, point) ?? a.draft;
    }
    a.last = point;
    this.paint();
    return true;
  }
  up(event: PointerEvent): boolean {
    const a = this.active;
    if (!a || a.id !== event.pointerId) return false;
    // 離れ際の圧力0や接触幅だけで、受け付け済みの操作を取り消さない。
    this.move(event);
    if (this.active !== a) return true;
    this.active = undefined;
    this.clearPredictions();
    if (a.mode === 'text') {
      const v = this.view();
      // 2本指のズーム開始を妨げないよう、文字の入力画面はタップの完了後に開く。
      if (
        v &&
        Math.hypot(a.last.x - a.start.x, a.last.y - a.start.y) <= 12 / v.scale
      )
        this.text(a.start);
      this.paint();
      return true;
    }
    if (a.mode === 'polygon') {
      const v = this.view();
      if (
        v &&
        this.polygon.length >= 3 &&
        Math.hypot(
          a.start.x - this.polygon[0].x,
          a.start.y - this.polygon[0].y,
        ) <=
          16 / v.scale
      )
        this.finishPolygon();
      else {
        this.polygon.push(a.start);
        this.polygonOptions ??= a.options;
        this.paint();
      }
      return true;
    }
    if (a.mode === 'erase') {
      if (a.erased.size)
        this.store.setAnnotations(
          a.before.filter((item) => !a.erased.has(item.id)),
        );
    } else if (a.draft) {
      if (a.mode === 'move' || a.mode === 'control')
        this.store.editAnnotation(a.draft);
      else if (
        a.draft.type === 'freehand' ||
        Math.hypot(a.last.x - a.start.x, a.last.y - a.start.y) > 0.1
      )
        this.store.setAnnotations([...a.before, a.draft], a.draft.id);
    }
    this.paint();
    return true;
  }
  finishPolygon() {
    if (this.polygon.length < 3) return;
    const o = this.polygonOptions ?? this.store.getSnapshot().drawing;
    const a: Annotation = {
      id: 'ink-' + crypto.randomUUID(),
      type: 'polygon',
      color: o.color,
      widthM: o.widthM,
      points: [...this.polygon],
    };
    this.polygon = [];
    this.polygonOptions = undefined;
    this.store.setAnnotations(
      [...this.store.getSnapshot().annotations, a],
      a.id,
    );
    this.paint();
  }
  cancel(keepPolygon = true) {
    this.active = undefined;
    this.clearPredictions();
    if (!keepPolygon) {
      this.polygon = [];
      this.polygonOptions = undefined;
    }
    this.paint();
  }
  resetPointers() {
    this.cancel();
    this.penNearby = false;
    this.hover = undefined;
  }
  dispose() {
    this.clearPredictions();
  }
  private clearPredictions() {
    clearTimeout(this.predictionTimer);
    this.predictionTimer = undefined;
    this.predicted = [];
  }
  hasPointer(id: number) {
    return this.active?.id === id;
  }
  getHover() {
    return this.hover;
  }
  preview(): readonly Annotation[] {
    const s = this.store.getSnapshot(),
      a = this.active;
    let items = s.annotations;
    if (a?.mode === 'erase')
      items = items.filter((item) => !a.erased.has(item.id));
    else if (a?.draft)
      items =
        a.mode === 'move' || a.mode === 'control'
          ? items.map((item) => (item.id === a.draft?.id ? a.draft : item))
          : [...items, a.draft];
    if (this.polygon.length) {
      const o = this.polygonOptions ?? s.drawing;
      items = [
        ...items,
        {
          id: 'pending-polygon',
          type: 'polygon',
          color: o.color,
          widthM: o.widthM,
          points: [...this.polygon],
        },
      ];
    }
    if (a?.draft?.type === 'freehand' && this.predicted.length) {
      items = [
        ...items,
        {
          ...a.draft,
          id: 'prediction',
          points: [
            a.draft.points[a.draft.points.length - 1],
            ...this.predicted,
          ],
        },
      ];
    }
    return items;
  }
}
