import { attachedAnnotations } from '../../domain/board/steps';
import type { Annotation } from '../../domain/board/annotations';
import type { BoardPiece } from '../../domain/board/model';
import {
  OverlayRenderer,
  drawOffsideMarkers,
} from '../render/overlay-renderer';
import { visiblePieces } from '../../domain/board/overlays';
import { includeOutsidePlayers } from '../../data/overlay-defaults';
import { AnnotationInput } from './annotation-input';
import { drawAnnotations } from '../render/annotation-renderer';
import { isEraser } from '../../domain/pen';
import { translateAnnotation } from '../../domain/board/annotations';
import {
  boundPosition,
  hitPiece,
  toScreen,
  toWorld,
} from '../../domain/board/viewport';
import {
  boardViewport,
  cameraFor,
  gestureCamera,
  panCamera,
  zoomCamera,
} from '../../domain/board/navigation';
import type { Viewport } from '../../domain/board/viewport';
import type { Camera, Point } from '../../domain/board/model';
import { movePiece, pixelPlayers } from '../../domain/board/model';
import { playSound } from '../../sound/sound';
import { spriteLift } from '../render/pixel-players';
import { drawPitch, drawPieces } from '../render/board-renderer';
import { BoardStore } from '../store';
type Contact = { point: Point; type: string };
type NavigationGesture = {
  ids: number[];
  start: Point[];
  view: Viewport;
  preview: Camera;
};
export class BoardInput {
  private overlays: OverlayRenderer;
  private overlayContext: CanvasRenderingContext2D;
  private ink: AnnotationInput;
  private inkContext: CanvasRenderingContext2D;
  private pitchContext: CanvasRenderingContext2D;
  private piecesContext: CanvasRenderingContext2D;
  private view: Viewport | undefined;
  private active:
    { id: number; pieceId: string; offset: Point; preview: Point } | undefined;
  private hold:
    { timer: ReturnType<typeof setTimeout>; point: Point } | undefined;
  private clearHold() {
    if (this.hold) clearTimeout(this.hold.timer);
    this.hold = undefined;
  }
  private contacts = new Map<number, Contact>();
  private gesture: NavigationGesture | undefined;
  private blocked = false;
  private panMode = false;
  private previewFrame: {
    pieces: readonly BoardPiece[];
    annotations: readonly Annotation[];
  } | null = null;
  private readOnly = false;
  setReadOnly(value: boolean) {
    this.abortAll();
    this.readOnly = value;
  }
  setPlaybackFrame(value: typeof this.previewFrame) {
    this.previewFrame = value;
    this.render();
  }
  private frame = 0;
  private observer: ResizeObserver;
  private cleanups: (() => void)[] = [];
  constructor(
    private pitch: HTMLCanvasElement,
    private canvas: HTMLCanvasElement,
    private store: BoardStore,
    private layout: (view: Viewport) => void,
    private inkCanvas: HTMLCanvasElement,
    requestText: (point: Point) => void,
    private overlayCanvas: HTMLCanvasElement,
    private requestPieceMenu: (id: string) => void = () => {},
  ) {
    const pitchContext = pitch.getContext('2d', { alpha: false });
    // 透明な複数レイヤーは通常の合成描画を使う。低遅延描画はChromeの一部環境で
    // 下の芝生を黒く覆うことがある（Chromium issue 450752884）。
    const piecesContext = canvas.getContext('2d', {
      alpha: true,
      desynchronized: false,
    });
    const inkContext = inkCanvas.getContext('2d', {
      alpha: true,
      desynchronized: false,
    });
    const overlayContext = overlayCanvas.getContext('2d');
    if (!pitchContext || !piecesContext || !inkContext || !overlayContext)
      throw new Error('Canvas 2D を利用できません');
    this.overlayContext = overlayContext;
    this.overlays = new OverlayRenderer(overlayContext);
    this.inkContext = inkContext;
    this.ink = new AnnotationInput(
      store,
      () => this.view,
      (e) => this.local(e),
      () => this.schedule(),
      requestText,
    );
    this.pitchContext = pitchContext;
    this.piecesContext = piecesContext;
    this.listen('pointerdown', this.down);
    this.listen('pointermove', this.move);
    this.listen('pointerup', this.up);
    this.listen('pointercancel', this.cancel);
    this.listen('lostpointercapture', this.cancel);
    this.listen('pointerenter', this.observePen);
    this.listen('pointerleave', this.observePen);
    const context = (event: MouseEvent) => {
      event.preventDefault();
      if (this.readOnly || !this.view) return;
      const piece = hitPiece(
        visiblePieces(
          this.store.getSnapshot().pieces,
          this.store.getSnapshot().overlays,
        ),
        this.local(event),
        this.view,
        this.lift(),
      );
      if (piece?.kind === 'PLAYER') {
        this.abortAll();
        this.requestPieceMenu(piece.id);
      }
    };
    canvas.addEventListener('contextmenu', context);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.cleanups.push(
      () => canvas.removeEventListener('contextmenu', context),
      () => canvas.removeEventListener('wheel', this.wheel),
    );
    const blur = () => this.abortAll();
    const visibility = () => {
      if (document.hidden) this.abortAll();
    };
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    this.cleanups.push(
      () => window.removeEventListener('blur', blur),
      () => document.removeEventListener('visibilitychange', visibility),
    );
    let before = store.getSnapshot();
    this.cleanups.push(
      store.subscribe(() => {
        const next = store.getSnapshot();
        if (before.pieces !== next.pieces && this.active) {
          this.clearHold();
          this.active = undefined;
          this.blocked = this.contacts.size > 0;
        }
        if (
          before.annotations !== next.annotations ||
          before.drawing !== next.drawing
        )
          this.ink.cancel(before.drawing === next.drawing);
        const geometryChanged =
          before.pitch !== next.pitch ||
          before.camera !== next.camera ||
          before.viewMode !== next.viewMode ||
          before.homeAttacksRight !== next.homeAttacksRight;
        before = next;
        if (geometryChanged) {
          this.clearHold();
          this.ink.cancel();
          this.gesture = undefined;
          this.active = undefined;
          this.refreshView();
          this.paintAll();
        } else this.schedule();
      }),
    );
    window.addEventListener('resize', this.resize);
    this.cleanups.push(() => window.removeEventListener('resize', this.resize));
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
  }
  private listen(type: string, action: (event: PointerEvent) => void) {
    const listener = (event: Event) => action(event as PointerEvent);
    this.canvas.addEventListener(type, listener);
    this.cleanups.push(() => this.canvas.removeEventListener(type, listener));
  }
  dispose() {
    this.clearHold();
    this.cleanups.forEach((cleanup) => cleanup());
    this.observer.disconnect();
    this.contacts.clear();
    this.ink.dispose();
    cancelAnimationFrame(this.frame);
  }
  setPanMode(value: boolean) {
    if (value === this.panMode) return;
    this.abortAll();
    this.panMode = value;
  }
  private refreshView(camera?: Camera) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const state = this.store.getSnapshot();
    this.view = boardViewport(
      rect.width,
      rect.height,
      state.pitch,
      state.viewMode,
      state.homeAttacksRight,
      camera ?? state.camera,
    );
  }
  private resize = () => {
    this.clearHold();
    this.active = undefined;
    this.ink.cancel();
    this.gesture = undefined;
    this.blocked = this.contacts.size > 0;
    this.refreshView();
    const rect = this.canvas.getBoundingClientRect(),
      dpr = window.devicePixelRatio || 1;
    if (!rect.width || !rect.height) return;

    for (const [canvas, context] of [
      [this.pitch, this.pitchContext],
      [this.canvas, this.piecesContext],
      [this.inkCanvas, this.inkContext],
      [this.overlayCanvas, this.overlayContext],
    ] as const) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.paintAll();
  };
  // ドット絵の選手は、足もとより上に絵があるので、つかむ所を上にずらす。
  private lift() {
    const a = this.store.getSnapshot().appearance;
    return pixelPlayers(a) && this.view
      ? spriteLift(a.size, this.view.scale)
      : 0;
  }
  private paintAll() {
    if (!this.view) return;
    drawPitch(this.pitchContext, this.store.getSnapshot().pitch, this.view);
    this.render();
    this.layout(this.view);
  }
  private schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.gesture) {
        this.refreshView(this.gesture.preview);
        this.paintAll();
      } else this.render();
    });
  }
  private render() {
    if (!this.view) return;
    const state = this.store.getSnapshot();
    const pieces =
      this.previewFrame?.pieces ??
      (this.active
        ? movePiece(state.pieces, this.active.pieceId, this.active.preview)
        : state.pieces);
    const displayed = visiblePieces(pieces, state.overlays);
    const lines = this.overlays.draw(
      pieces,
      state.pitch,
      this.view,
      state.overlays,
      state.homeAttacksRight,
      includeOutsidePlayers,
      state.appearance,
    );
    drawAnnotations(
      this.inkContext,
      state.drawing.visible
        ? attachedAnnotations(
            this.previewFrame?.annotations ?? this.ink.preview(),
            pieces,
          )
        : [],
      this.view,
      this.readOnly ? null : state.selectedAnnotationId,
    );
    drawPieces(
      this.piecesContext,
      displayed,
      this.view,
      this.readOnly ? '' : state.selectedId,
      this.active?.pieceId,
      state.overlays.labels,
      state.overlays.labelMode,
      state.appearance,
      state.playback.onionSkin && !this.previewFrame
        ? visiblePieces(
            state.steps[
              Math.max(
                0,
                state.steps.findIndex(
                  (step) => step.id === state.activeStepId,
                ) - 1,
              )
            ].pieces,
            state.overlays,
          ).filter(() => state.steps[0].id !== state.activeStepId)
        : [],
    );
    if (state.overlays.highlightOffside)
      drawOffsideMarkers(this.piecesContext, displayed, this.view, lines);
    const hover = this.ink.getHover();
    if (hover) {
      const p = toScreen(hover.point, this.view),
        ctx = this.piecesContext;
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, hover.eraser ? 12 : 4, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = '#183b30';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }
  private local(event: { clientX: number; clientY: number }): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  private observePen = (event: PointerEvent) => {
    this.ink.track(event);
    if (event.pointerType !== 'pen') return;
    let removed = false;
    for (const [id, contact] of this.contacts)
      if (contact.type === 'touch') {
        removed = true;
        this.contacts.delete(id);
        if (this.active?.id === id) this.active = undefined;
      }
    if (removed && this.gesture) {
      this.abortNavigation();
    }
    this.blocked = false;
  };
  private down = (event: PointerEvent) => {
    this.clearHold();
    event.preventDefault();
    if (this.readOnly) return;
    this.observePen(event);
    if (
      (event.button !== 0 &&
        !(event.pointerType === 'pen' && isEraser(event.buttons))) ||
      !this.view ||
      this.ink.blocked(event)
    )
      return;
    // コマの移動では指の接触幅で除外しない。幅は端末や押し方によって変わる。
    // ペン操作中の指は下の条件で除外する。
    if (
      this.active &&
      this.contacts.get(this.active.id)?.type === 'pen' &&
      event.pointerType === 'touch'
    )
      return;
    const point = this.local(event);
    this.contacts.set(event.pointerId, { point, type: event.pointerType });
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* 合成入力では capture できない場合がある */
    }
    if (this.blocked) return;
    if (this.contacts.size === 2) {
      const entries = [...this.contacts];
      this.active = undefined;
      this.ink.cancel();
      if (entries.every((entry) => entry[1].type === 'touch')) {
        this.gesture = {
          ids: entries.map((entry) => entry[0]),
          start: entries.map((entry) => entry[1].point),
          view: this.view,
          preview: cameraFor(this.view),
        };
      } else this.blocked = true;
      this.schedule();
      return;
    }
    if (this.contacts.size > 2) {
      this.abortNavigation();
      this.active = undefined;
      this.blocked = true;
      return;
    }
    if (
      this.panMode &&
      !(event.pointerType === 'pen' && isEraser(event.buttons))
    ) {
      this.gesture = {
        ids: [event.pointerId],
        start: [point],
        view: this.view,
        preview: cameraFor(this.view),
      };
      return;
    }
    const snapshot = this.store.getSnapshot();
    const piece = hitPiece(
      visiblePieces(snapshot.pieces, snapshot.overlays),
      point,
      this.view,
      this.lift(),
    );
    const world = toWorld(point, this.view);
    if (this.ink.down(event, world, !!piece)) {
      this.schedule();
      return;
    }
    if (!piece) return;
    this.store.select(piece.id);
    if (event.pointerType === 'touch' && piece.kind === 'PLAYER')
      this.hold = {
        point,
        timer: setTimeout(() => {
          this.active = undefined;
          this.blocked = true;
          this.clearHold();
          this.requestPieceMenu(piece.id);
          this.schedule();
        }, 550),
      };
    this.active = {
      id: event.pointerId,
      pieceId: piece.id,
      offset: { x: piece.x - world.x, y: piece.y - world.y },
      preview: piece,
    };
    this.canvas.focus({ preventScroll: true });
    this.schedule();
  };
  private updatePreview(event: PointerEvent) {
    if (!this.active || !this.view) return;
    const point = toWorld(this.local(event), this.view);
    this.active.preview = boundPosition(
      { x: point.x + this.active.offset.x, y: point.y + this.active.offset.y },
      this.view,
    );
  }
  private updateNavigation() {
    const gesture = this.gesture;
    if (!gesture) return;
    const current = gesture.ids.map((id) => this.contacts.get(id)?.point);
    if (current.some((point) => !point)) return;
    if (gesture.ids.length === 2)
      gesture.preview = gestureCamera(
        gesture.view,
        [gesture.start[0], gesture.start[1]],
        [current[0]!, current[1]!],
      );
    else
      gesture.preview = panCamera(gesture.view, {
        x: current[0]!.x - gesture.start[0].x,
        y: current[0]!.y - gesture.start[0].y,
      });
  }
  private move = (event: PointerEvent) => {
    if (
      this.hold &&
      Math.hypot(
        this.local(event).x - this.hold.point.x,
        this.local(event).y - this.hold.point.y,
      ) > 2
    )
      this.clearHold();
    event.preventDefault();
    this.observePen(event);
    const contact = this.contacts.get(event.pointerId);
    if (!contact || this.blocked || !event.buttons) return;
    contact.point = this.local(event);
    if (this.gesture) {
      this.updateNavigation();
      this.schedule();
    } else if (this.ink.move(event)) {
      this.schedule();
    } else if (this.active?.id === event.pointerId) {
      this.updatePreview(event);
      this.schedule();
    }
  };
  private up = (event: PointerEvent) => {
    this.clearHold();
    this.ink.track(event);
    const contact = this.contacts.get(event.pointerId);
    if (contact) contact.point = this.local(event);

    if (this.gesture?.ids.includes(event.pointerId) && !this.blocked) {
      this.updateNavigation();
      const camera = this.gesture.preview;
      this.gesture = undefined;
      this.blocked = true;
      this.store.setCamera(camera);
    } else if (!this.blocked && this.ink.up(event)) {
      this.schedule();
    } else if (this.active?.id === event.pointerId && !this.blocked) {
      this.updatePreview(event);
      const { pieceId, preview } = this.active;
      this.active = undefined;
      this.store.move(pieceId, preview);
      playSound('move');
    }
    this.contacts.delete(event.pointerId);
    if (!this.contacts.size) this.blocked = false;
    this.schedule();
  };
  private cancel = (event: PointerEvent) => {
    this.clearHold();
    if (event.type === 'pointercancel') this.ink.track(event);
    if (!this.contacts.has(event.pointerId)) return;
    if (this.ink.hasPointer(event.pointerId)) this.ink.cancel();
    if (this.active?.id === event.pointerId) this.active = undefined;
    if (this.gesture?.ids.includes(event.pointerId)) {
      this.abortNavigation();
      this.blocked = true;
    }
    this.contacts.delete(event.pointerId);
    if (!this.contacts.size) this.blocked = false;
    this.schedule();
  };
  private abortNavigation() {
    this.gesture = undefined;
    this.refreshView();
    this.paintAll();
  }
  private abortAll() {
    this.clearHold();
    this.ink.resetPointers();
    this.active = undefined;
    this.contacts.clear();
    this.blocked = false;
    this.abortNavigation();
  }
  private wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (this.readOnly || !this.view || this.contacts.size) return;
    const unit =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? this.view.heightPx
          : 1;
    this.store.setCamera(
      zoomCamera(
        this.view,
        Math.exp(-event.deltaY * unit * 0.0015),
        this.local(event),
      ),
    );
  };
  zoom(factor: number) {
    if (this.view)
      this.store.setCamera(
        zoomCamera(this.view, factor, {
          x: this.view.widthPx / 2,
          y: this.view.heightPx / 2,
        }),
      );
  }
  finishPolygon() {
    this.ink.finishPolygon();
  }
  cancelDrawing() {
    this.ink.cancel(false);
  }
  moveAnnotationWithKey(id: string, key: string, control = false): boolean {
    if (this.readOnly) return false;
    const dirs: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const a = this.store
        .getSnapshot()
        .annotations.find((item) => item.id === id),
      d = dirs[key],
      v = this.view;
    if (!a || !d || !v) return false;
    const origin = toWorld({ x: 0, y: 0 }, v),
      next = toWorld({ x: d.x * v.scale * 0.5, y: d.y * v.scale * 0.5 }, v),
      delta = { x: next.x - origin.x, y: next.y - origin.y };
    if (control && a.type === 'arrow' && a.control)
      this.store.editAnnotation({
        ...a,
        control: { x: a.control.x + delta.x, y: a.control.y + delta.y },
      });
    else this.store.editAnnotation(translateAnnotation(a, delta));
    return true;
  }
  moveWithKey(id: string, key: string): boolean {
    if (this.readOnly) return false;
    const directions: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const direction = directions[key],
      piece = this.store.getSnapshot().pieces.find((piece) => piece.id === id);
    if (
      !direction ||
      !piece ||
      !this.view ||
      (piece.teamId === 'AWAY' && !this.store.getSnapshot().overlays.awayTeam)
    )
      return false;
    const screen = toScreen(piece, this.view);
    const world = boundPosition(
      toWorld(
        {
          x: screen.x + direction.x * this.view.scale * 0.5,
          y: screen.y + direction.y * this.view.scale * 0.5,
        },
        this.view,
      ),
      this.view,
    );
    const projected = toScreen(world, this.view);
    if (
      projected.x < 24 ||
      projected.y < 24 ||
      projected.x > this.view.widthPx - 24 ||
      projected.y > this.view.heightPx - 24
    )
      this.store.setCamera({
        ...this.store.getSnapshot().camera,
        center: world,
      });
    this.store.move(id, world);
    return true;
  }
}
