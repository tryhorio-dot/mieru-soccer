import { formats } from '../../data/board';
import {
  boundPosition,
  createViewport,
  hitPiece,
  toScreen,
  toWorld,
} from '../../domain/board/viewport';
import type { Viewport } from '../../domain/board/viewport';
import type { Point } from '../../domain/board/model';
import { movePiece } from '../../domain/board/model';
import { drawPitch, drawPieces } from '../render/board-renderer';
import { BoardStore } from '../store';

export class BoardInput {
  private pitchContext: CanvasRenderingContext2D;
  private piecesContext: CanvasRenderingContext2D;
  private view: Viewport | undefined;
  private active:
    { id: number; pieceId: string; offset: Point; preview: Point } | undefined;
  private contacts = new Set<number>();
  private blocked = false;
  private frame = 0;
  private observer: ResizeObserver;
  private cleanups: (() => void)[] = [];
  private formatId;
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
    this.formatId = store.getSnapshot().formatId;
    this.listen('pointerdown', this.down);
    this.listen('pointermove', this.move);
    this.listen('pointerup', this.up);
    this.listen('pointercancel', this.cancel);
    this.listen('lostpointercapture', this.cancel);
    const context = (event: Event) => event.preventDefault();
    canvas.addEventListener('contextmenu', context);
    this.cleanups.push(() =>
      canvas.removeEventListener('contextmenu', context),
    );
    const blur = () => this.abortAll();
    window.addEventListener('blur', blur);
    const visibility = () => {
      if (document.hidden) this.abortAll();
    };
    document.addEventListener('visibilitychange', visibility);
    this.cleanups.push(
      () => window.removeEventListener('blur', blur),
      () => document.removeEventListener('visibilitychange', visibility),
    );
    let previousPieces = store.getSnapshot().pieces;
    this.cleanups.push(
      store.subscribe(() => {
        if (this.active && previousPieces !== store.getSnapshot().pieces) {
          this.active = undefined;
          this.blocked = this.contacts.size > 0;
        }
        previousPieces = store.getSnapshot().pieces;
        if (this.formatId !== store.getSnapshot().formatId) {
          this.formatId = store.getSnapshot().formatId;
          this.resize();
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
    this.abortAll();
    cancelAnimationFrame(this.frame);
  }
  private resize = () => {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.active = undefined;
    const format = formats[this.store.getSnapshot().formatId];
    this.view = createViewport(
      rect.width,
      rect.height,
      format.lengthM,
      format.widthM,
    );
    const dpr = window.devicePixelRatio || 1;
    for (const [canvas, context] of [
      [this.pitch, this.pitchContext],
      [this.canvas, this.piecesContext],
    ] as const) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    drawPitch(this.pitchContext, format, this.view);
    // Canvas のサイズ変更で画面が消去されるため、コマも同じ処理内で描き直す。
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.render();
    this.layout(this.view);
  };
  private schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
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
  private local(event: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  private down = (event: PointerEvent) => {
    event.preventDefault();
    if (event.button !== 0 || !this.view) return;
    this.contacts.add(event.pointerId);
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* 合成イベントなど capture 不可の場合も盤面内で扱う */
    }
    if (this.contacts.size > 1) {
      this.active = undefined;
      this.blocked = true;
      this.schedule();
      return;
    }
    if (
      this.blocked ||
      (event.pointerType === 'touch' &&
        Math.max(event.width, event.height) >= 32)
    )
      return;
    const piece = hitPiece(
      this.store.getSnapshot().pieces,
      this.local(event),
      this.view,
    );
    if (!piece) return;
    const world = toWorld(this.local(event), this.view);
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
  private move = (event: PointerEvent) => {
    event.preventDefault();
    if (this.active?.id !== event.pointerId || this.blocked) return;
    if (!event.buttons) return;
    this.updatePreview(event);
    this.schedule();
  };
  private up = (event: PointerEvent) => {
    if (this.active?.id === event.pointerId && !this.blocked) {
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
    if (this.active?.id === event.pointerId) this.active = undefined;
    this.contacts.delete(event.pointerId);
    if (!this.contacts.size) this.blocked = false;
    this.schedule();
  };
  private abortAll() {
    this.active = undefined;
    this.contacts.clear();
    this.blocked = false;
    this.schedule();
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
    const world = toWorld(
      {
        x: screen.x + direction.x * this.view.scale * 0.5,
        y: screen.y + direction.y * this.view.scale * 0.5,
      },
      this.view,
    );
    this.store.move(id, boundPosition(world, this.view));
    return true;
  }
}
