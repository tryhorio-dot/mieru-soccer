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
import { movePiece } from '../../domain/board/model';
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
  private pitchContext: CanvasRenderingContext2D;
  private piecesContext: CanvasRenderingContext2D;
  private view: Viewport | undefined;
  private active:
    { id: number; pieceId: string; offset: Point; preview: Point } | undefined;
  private contacts = new Map<number, Contact>();
  private gesture: NavigationGesture | undefined;
  private blocked = false;
  private panMode = false;
  private frame = 0;
  private observer: ResizeObserver;
  private cleanups: (() => void)[] = [];
  constructor(
    private pitch: HTMLCanvasElement,
    private canvas: HTMLCanvasElement,
    private store: BoardStore,
    private layout: (view: Viewport) => void,
  ) {
    const pitchContext = pitch.getContext('2d', { alpha: false });
    const piecesContext = canvas.getContext('2d', { desynchronized: true });
    if (!pitchContext || !piecesContext)
      throw new Error('Canvas 2D を利用できません');
    this.pitchContext = pitchContext;
    this.piecesContext = piecesContext;
    this.listen('pointerdown', this.down);
    this.listen('pointermove', this.move);
    this.listen('pointerup', this.up);
    this.listen('pointercancel', this.cancel);
    this.listen('lostpointercapture', this.cancel);
    const context = (event: Event) => event.preventDefault();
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
          this.active = undefined;
          this.blocked = this.contacts.size > 0;
        }
        const geometryChanged =
          before.pitch !== next.pitch ||
          before.camera !== next.camera ||
          before.viewMode !== next.viewMode ||
          before.homeAttacksRight !== next.homeAttacksRight;
        before = next;
        if (geometryChanged) {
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
    this.cleanups.forEach((cleanup) => cleanup());
    this.observer.disconnect();
    this.contacts.clear();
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
    this.active = undefined;
    this.gesture = undefined;
    this.blocked = this.contacts.size > 0;
    this.refreshView();
    const rect = this.canvas.getBoundingClientRect(),
      dpr = window.devicePixelRatio || 1;
    if (!rect.width || !rect.height) return;

    for (const [canvas, context] of [
      [this.pitch, this.pitchContext],
      [this.canvas, this.piecesContext],
    ] as const) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.paintAll();
  };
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
    const pieces = this.active
      ? movePiece(state.pieces, this.active.pieceId, this.active.preview)
      : state.pieces;
    drawPieces(
      this.piecesContext,
      pieces,
      this.view,
      state.selectedId,
      this.active?.pieceId,
    );
  }
  private local(event: { clientX: number; clientY: number }): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  private down = (event: PointerEvent) => {
    event.preventDefault();
    if (
      event.button !== 0 ||
      !this.view ||
      (event.pointerType === 'touch' &&
        Math.max(event.width, event.height) >= 32)
    )
      return;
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
    if (this.panMode) {
      this.gesture = {
        ids: [event.pointerId],
        start: [point],
        view: this.view,
        preview: cameraFor(this.view),
      };
      return;
    }
    const piece = hitPiece(this.store.getSnapshot().pieces, point, this.view);
    if (!piece) return;
    const world = toWorld(point, this.view);
    this.store.select(piece.id);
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
    if (
      !this.active ||
      !this.view ||
      (event.pointerType === 'touch' &&
        Math.max(event.width, event.height) >= 32)
    )
      return;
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
    event.preventDefault();
    const contact = this.contacts.get(event.pointerId);
    if (
      !contact ||
      this.blocked ||
      !event.buttons ||
      (event.pointerType === 'touch' &&
        Math.max(event.width, event.height) >= 32)
    )
      return;
    contact.point = this.local(event);
    if (this.gesture) {
      this.updateNavigation();
      this.schedule();
    } else if (this.active?.id === event.pointerId) {
      this.updatePreview(event);
      this.schedule();
    }
  };
  private up = (event: PointerEvent) => {
    const contact = this.contacts.get(event.pointerId);
    if (
      contact &&
      !(
        event.pointerType === 'touch' &&
        Math.max(event.width, event.height) >= 32
      )
    )
      contact.point = this.local(event);

    if (this.gesture?.ids.includes(event.pointerId) && !this.blocked) {
      this.updateNavigation();
      const camera = this.gesture.preview;
      this.gesture = undefined;
      this.blocked = true;
      this.store.setCamera(camera);
    } else if (this.active?.id === event.pointerId && !this.blocked) {
      this.updatePreview(event);
      const { pieceId, preview } = this.active;
      this.active = undefined;
      this.store.move(pieceId, preview);
    }
    this.contacts.delete(event.pointerId);
    if (!this.contacts.size) this.blocked = false;
    this.schedule();
  };
  private cancel = (event: PointerEvent) => {
    if (!this.contacts.has(event.pointerId)) return;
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
    this.active = undefined;
    this.contacts.clear();
    this.blocked = false;
    this.abortNavigation();
  }
  private wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (!this.view || this.contacts.size) return;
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
  moveWithKey(id: string, key: string): boolean {
    const directions: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const direction = directions[key],
      piece = this.store.getSnapshot().pieces.find((piece) => piece.id === id);
    if (!direction || !piece || !this.view) return false;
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
