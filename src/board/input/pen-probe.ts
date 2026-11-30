import {
  sweepsStroke,
  isEraser,
  rejectTouch,
  toInkPoint,
} from '../../domain/pen';
import type { Drawing, InkPoint, InkStroke } from '../../domain/pen';

export interface ProbeOptions {
  pressure: boolean;
  predictions: boolean;
  touch: boolean;
  eraser: boolean;
}
export type ProbeAction =
  'idle' | 'draw' | 'erase' | 'hover' | 'ignored' | 'cancel';
export interface ProbeStats {
  pointerType: string;
  pressure: number;
  minPressure: number | null;
  maxPressure: number | null;
  penButtons: number[];
  buttons: number;
  tiltX: number;
  tiltY: number;
  hover: number;
  rejected: number;
  coalesced: number;
  predicted: number;
  strokes: number;
  canceled: number;
  action: ProbeAction;
  desynchronized: boolean | null;
  coalescedSupported: boolean;
  predictedSupported: boolean;
}
export function initialStats(): ProbeStats {
  return {
    penButtons: [],
    pointerType: '',
    pressure: 0,
    minPressure: null,
    maxPressure: null,
    buttons: 0,
    tiltX: 0,
    tiltY: 0,
    hover: 0,
    rejected: 0,
    coalesced: 0,
    predicted: 0,
    strokes: 0,
    canceled: 0,
    action: 'idle',
    desynchronized: null,
    coalescedSupported: false,
    predictedSupported: false,
  };
}

export class PenProbe {
  private context: CanvasRenderingContext2D;
  private overlayContext: CanvasRenderingContext2D;
  private scale = 1;
  private lastPenAt = -Infinity;
  private penNearby = false;
  private active:
    | {
        id: number;
        type: string;
        before: InkStroke[];
        stroke?: InkStroke;
        eraseFrom?: InkPoint;
      }
    | undefined;
  private predictions: InkPoint[] = [];
  private hoverPoint: InkPoint | undefined;
  private stats = initialStats();
  private reportTimer: ReturnType<typeof setTimeout> | undefined;
  private predictionTimer: ReturnType<typeof setTimeout> | undefined;
  private observer: ResizeObserver;
  private removeListeners: (() => void)[] = [];
  private options: ProbeOptions;
  constructor(
    private canvas: HTMLCanvasElement,
    private overlay: HTMLCanvasElement,
    private drawing: Drawing,
    options: ProbeOptions,
    desynchronized: boolean,
    private report: (stats: ProbeStats) => void,
  ) {
    this.options = options;
    const context = canvas.getContext('2d', { alpha: false, desynchronized });
    const overlayContext = overlay.getContext('2d');
    if (!context || !overlayContext)
      throw new Error('Canvas 2D を利用できません');
    this.context = context;
    this.overlayContext = overlayContext;
    this.stats.desynchronized =
      context.getContextAttributes?.().desynchronized ?? null;
    this.stats.coalescedSupported =
      typeof PointerEvent.prototype.getCoalescedEvents === 'function';
    this.stats.predictedSupported =
      typeof PointerEvent.prototype.getPredictedEvents === 'function';
    this.listen('pointerdown', this.down);
    this.listen('pointermove', this.move);
    this.listen('pointerup', this.up);
    this.listen('pointercancel', this.cancel);
    this.listen('lostpointercapture', this.cancel);
    this.listen('pointerleave', this.leave);
    this.listen('pointerenter', this.enter);
    const contextMenu = (event: Event) => event.preventDefault();
    canvas.addEventListener('contextmenu', contextMenu);
    this.removeListeners.push(() =>
      canvas.removeEventListener('contextmenu', contextMenu),
    );
    const blur = () => {
      this.rollback();
      this.penNearby = false;
      this.hoverPoint = undefined;
      this.clearPreview();
    };
    window.addEventListener('blur', blur);
    const visibility = () => {
      if (document.hidden) blur();
    };
    document.addEventListener('visibilitychange', visibility);
    this.removeListeners.push(
      () => window.removeEventListener('blur', blur),
      () => document.removeEventListener('visibilitychange', visibility),
    );
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
    this.resize();
  }
  private listen(type: string, handler: (event: PointerEvent) => void) {
    const listener = (event: Event) => handler(event as PointerEvent);
    this.canvas.addEventListener(type, listener);
    this.removeListeners.push(() =>
      this.canvas.removeEventListener(type, listener),
    );
  }
  setOptions(options: ProbeOptions) {
    // 比較設定の変更時には、途中の操作を取り消してから切り替える。
    this.rollback();
    this.options = options;
    this.clearPreview();
    this.redraw();
  }
  dispose() {
    this.rollback();
    this.observer.disconnect();
    this.removeListeners.forEach((remove) => remove());
    clearTimeout(this.reportTimer);
    clearTimeout(this.predictionTimer);
  }
  clear() {
    this.active = undefined;
    this.drawing.strokes = [];
    this.clearPreview();
    this.redraw();
    this.publish();
  }
  private publish() {
    this.stats.strokes = this.drawing.strokes.length;
    if (this.reportTimer) return;
    // 描画中に React を毎イベント更新しない。表示値だけを約10Hzで更新する。
    this.reportTimer = setTimeout(() => {
      this.reportTimer = undefined;
      this.report({ ...this.stats });
    }, 100);
  }
  private resize = () => {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    for (const element of [this.canvas, this.overlay]) {
      element.width = Math.round(rect.width * dpr);
      element.height = Math.round(rect.height * dpr);
    }
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.overlayContext.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 試し書き面の幅を10mとして保持する。正式な競技場ではない。
    this.scale = rect.width / 10;
    this.redraw();
    this.drawOverlay();
    this.publish();
  };
  private point(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return toInkPoint(
      event.clientX - rect.left,
      event.clientY - rect.top,
      this.scale,
      event.pressure,
    );
  }
  private observe(event: PointerEvent) {
    const now = performance.now();
    if (event.pointerType === 'pen') {
      if (!this.stats.penButtons.includes(event.buttons))
        this.stats.penButtons.push(event.buttons);
      this.lastPenAt = now;
      this.penNearby = true;
      if (this.active?.type === 'touch') this.rollback();
    }
    this.stats.pointerType = event.pointerType;
    this.stats.pressure = event.pressure;
    this.stats.buttons = event.buttons;
    this.stats.tiltX = event.tiltX;
    this.stats.tiltY = event.tiltY;
    if (
      event.pointerType === 'pen' &&
      event.buttons !== 0 &&
      !isEraser(event.buttons)
    ) {
      this.stats.minPressure = Math.min(
        this.stats.minPressure ?? 1,
        event.pressure,
      );
      this.stats.maxPressure = Math.max(
        this.stats.maxPressure ?? 0,
        event.pressure,
      );
    }
    const rejected =
      event.pointerType === 'touch' &&
      (!this.options.touch ||
        rejectTouch(
          now,
          this.lastPenAt,
          this.penNearby,
          event.width,
          event.height,
        ));
    if (rejected) {
      this.stats.rejected++;
      this.stats.action = 'ignored';
    }
    this.publish();
    // 接触面積の変化はそのサンプルだけを無視する。受け付け済みの線や消去を巻き戻さない。
    if (!rejected) return 'allow';
    return this.options.touch &&
      !rejectTouch(now, this.lastPenAt, this.penNearby, 0, 0)
      ? 'pause'
      : 'cancel';
  }
  private down = (event: PointerEvent) => {
    event.preventDefault();
    if (
      this.observe(event) !== 'allow' ||
      this.active ||
      (event.pointerType === 'mouse' && event.button !== 0)
    )
      return;
    this.active = {
      id: event.pointerId,
      type: event.pointerType,
      before: [...this.drawing.strokes],
    };
    // 合成イベントでは capture できない場合がある。実入力では盤面外まで追跡する。
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* capture 不可でも盤面内の入力は扱う */
    }
    this.add(event);
  };
  private move = (event: PointerEvent) => {
    event.preventDefault();
    const decision = this.observe(event);
    if (decision !== 'allow') {
      if (this.active?.id === event.pointerId) {
        if (decision === 'cancel') this.rollback();
        else this.pauseSegment();
      }
      return;
    }
    if (this.active?.id === event.pointerId) {
      if (!event.buttons) {
        // 指の離れ際のボタン値だけで、既に描いたものを取り消さない。
        this.clearPreview();
        if (event.pointerType !== 'touch') this.finish();
        return;
      }
      const coalesced = event.getCoalescedEvents?.() ?? [];
      this.stats.coalesced += coalesced.length;
      for (const sample of coalesced.length ? coalesced : [event]) {
        if (
          event.pointerType === 'touch' &&
          Math.max(sample.width, sample.height) >= 32
        ) {
          this.stats.rejected++;
          this.pauseSegment();
        } else this.add(sample);
      }
      this.predictions = [];
      if (
        this.options.predictions &&
        !this.options.eraser &&
        !isEraser(event.buttons)
      ) {
        const predicted = event.getPredictedEvents?.() ?? [];
        this.stats.predicted += predicted.length;
        const last = this.active.stroke?.points.at(-1);
        if (last && predicted.length)
          this.predictions = [
            last,
            ...predicted.map((sample) => this.point(sample)),
          ];
      }
      this.drawOverlay();
      clearTimeout(this.predictionTimer);
      this.predictionTimer = setTimeout(() => {
        this.predictions = [];
        this.drawOverlay();
      }, 60);
    } else if (event.pointerType === 'pen' && !event.buttons) {
      this.stats.hover++;
      this.stats.action = 'hover';
      this.hoverPoint = this.point(event);
      this.drawOverlay();
    }
    this.publish();
  };
  private add(event: PointerEvent) {
    if (!this.active) return;
    const point = this.point(event);
    this.hoverPoint = undefined;
    if (this.options.eraser || isEraser(event.buttons)) {
      this.active.stroke = undefined;
      this.stats.action = 'erase';
      this.erase(point);
    } else {
      this.active.eraseFrom = undefined;
      this.stats.action = 'draw';
      if (!this.active.stroke) {
        this.active.stroke = { points: [] };
        this.drawing.strokes.push(this.active.stroke);
      }
      const previous = this.active.stroke.points.at(-1) ?? point;
      this.active.stroke.points.push(point);
      this.segment(this.context, previous, point);
    }
    this.publish();
  }
  private up = (event: PointerEvent) => {
    const decision = this.observe(event);
    if (this.active?.id !== event.pointerId) return;
    if (decision === 'cancel') {
      this.rollback();
      return;
    }
    if (decision === 'allow') {
      const point = this.point(event);
      if (this.active.eraseFrom) this.erase(point);
      else if (this.active.stroke) {
        const previous = this.active.stroke.points.at(-1);
        if (previous && (previous.x !== point.x || previous.y !== point.y)) {
          point.pressure = previous.pressure;
          this.active.stroke.points.push(point);
          this.segment(this.context, previous, point);
        }
      }
    }
    this.finish();
  };
  private finish() {
    this.active = undefined;
    this.clearPreview();
    this.publish();
  }
  private pauseSegment() {
    if (!this.active) return;
    this.active.stroke = undefined;
    this.active.eraseFrom = undefined;
    this.clearPreview();
  }
  private erase(point: InkPoint) {
    if (!this.active) return;
    const radiusM =
      this.active.type === 'touch' ? Math.max(0.18, 12 / this.scale) : 0.18;
    const from = this.active.eraseFrom ?? point;
    this.drawing.strokes = this.drawing.strokes.filter(
      (stroke) => !sweepsStroke(from, point, stroke, radiusM),
    );
    this.active.eraseFrom = point;
    this.redraw();
  }
  private cancel = (event: PointerEvent) => {
    if (this.active?.id === event.pointerId) this.rollback();
  };
  private rollback() {
    if (!this.active) return;
    this.drawing.strokes = this.active.before;
    this.active = undefined;
    this.stats.action = 'cancel';
    this.stats.canceled++;
    this.clearPreview();
    this.redraw();
    this.publish();
  }
  private enter = (event: PointerEvent) => {
    this.observe(event);
  };
  private leave = (event: PointerEvent) => {
    if (event.pointerType === 'pen') {
      this.lastPenAt = performance.now();
      this.penNearby = false;
    }
    this.hoverPoint = undefined;
    this.clearPreview();
  };
  private segment(context: CanvasRenderingContext2D, a: InkPoint, b: InkPoint) {
    context.strokeStyle = '#145c43';
    context.fillStyle = '#145c43';
    context.lineWidth =
      this.scale * (this.options.pressure ? 0.035 + b.pressure * 0.13 : 0.09);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (a.x === b.x && a.y === b.y) {
      context.beginPath();
      context.arc(
        b.x * this.scale,
        b.y * this.scale,
        context.lineWidth / 2,
        0,
        Math.PI * 2,
      );
      context.fill();
    } else {
      context.beginPath();
      context.moveTo(a.x * this.scale, a.y * this.scale);
      context.lineTo(b.x * this.scale, b.y * this.scale);
      context.stroke();
    }
  }
  private redraw() {
    const rect = this.canvas.getBoundingClientRect();
    this.context.fillStyle = '#fbfdfc';
    this.context.fillRect(0, 0, rect.width, rect.height);
    for (const stroke of this.drawing.strokes) {
      stroke.points.forEach((point, i) =>
        this.segment(this.context, stroke.points[Math.max(0, i - 1)], point),
      );
    }
  }
  private clearPreview() {
    this.predictions = [];
    this.drawOverlay();
  }
  private drawOverlay() {
    const rect = this.canvas.getBoundingClientRect();
    const ctx = this.overlayContext;
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.globalAlpha = 0.45;
    this.predictions.forEach((point, i) => {
      if (i) this.segment(ctx, this.predictions[i - 1], point);
    });
    ctx.globalAlpha = 1;
    if (this.hoverPoint) {
      ctx.strokeStyle = '#a44c00';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        this.hoverPoint.x * this.scale,
        this.hoverPoint.y * this.scale,
        9,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
  }
}
