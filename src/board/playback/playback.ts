import {
  attachedAnnotations,
  playbackFrame,
  stepDuration,
} from '../../domain/board/steps';
import type { BoardStore } from '../store';
import type { BoardInput } from '../input/board-input';
export class Playback {
  private state = { playing: false, paused: false, index: 0 };
  private listeners = new Set<() => void>();
  private frame = 0;
  private position = 0;
  private lastTime = 0;
  private render: BoardInput['setPlaybackFrame'] = () => {};
  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  constructor(private store: BoardStore) {}
  private update(patch: Partial<typeof this.state>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  attach(render: BoardInput['setPlaybackFrame']) {
    this.render = render;
    let before = this.store.getSnapshot();
    const unsubscribe = this.store.subscribe(() => {
      const next = this.store.getSnapshot();
      if (
        (this.state.playing || this.state.paused) &&
        (next.steps !== before.steps ||
          next.activeStepId !== before.activeStepId ||
          next.pitch !== before.pitch)
      )
        this.stop();
      before = next;
    });
    const visibility = () => {
      if (document.hidden && this.state.playing) this.pause();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelAnimationFrame(this.frame);
      unsubscribe();
      document.removeEventListener('visibilitychange', visibility);
      this.render(null);
    };
  }
  play() {
    const s = this.store.getSnapshot();
    if (s.steps.length < 2) return;
    if (!this.state.paused) {
      const index = s.steps.findIndex((step) => step.id === s.activeStepId);
      this.position = index >= s.steps.length - 1 ? 0 : index;
    }
    this.lastTime = performance.now();
    this.update({
      playing: true,
      paused: false,
      index: Math.floor(this.position),
    });
    this.tick(this.lastTime);
  }
  pause() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.update({ playing: false, paused: true });
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.render(null);
    this.update({ playing: false, paused: false });
  }
  seek(id: string) {
    this.stop();
    this.store.selectStep(id);
  }
  private tick = (now: number) => {
    if (!this.state.playing) return;
    const s = this.store.getSnapshot(),
      last = s.steps.length - 1;
    this.position += (now - this.lastTime) / stepDuration(s.playback.speed);
    this.lastTime = now;
    if (this.position >= last) {
      if (s.playback.loop) this.position %= last;
      else {
        this.stop();
        this.store.selectStep(s.steps[last].id);
        return;
      }
    }
    const result = playbackFrame(s.steps, this.position);
    this.render({
      pieces: result.pieces,
      annotations: [
        ...result.annotations,
        ...attachedAnnotations(s.sharedAnnotations, result.pieces),
      ],
    });
    if (result.index !== this.state.index) this.update({ index: result.index });
    this.frame = requestAnimationFrame(this.tick);
  };
}
