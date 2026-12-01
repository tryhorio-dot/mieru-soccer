import { readSetting, writeSetting } from '../storage/boards';

// 操作音と、もんだいの結果（◎○△）の効果音。音声ファイルは使わず、Web Audio でその場で作る
// （オフラインで動き、素材のライセンスも要らない）。音のオン・オフは端末の中（IndexedDB）に覚える。

export type SoundKind = 'tap' | 'move' | 'great' | 'good' | 'try';

let context: AudioContext | null = null;
let enabled = true;
const listeners = new Set<() => void>();

export const soundEnabled = () => enabled;
export function subscribeSound(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function setSoundEnabled(on: boolean) {
  enabled = on;
  listeners.forEach((l) => l());
  void writeSetting('sound', on).catch(() => {});
}
// 起動時に、前に選んだオン・オフを読む（読めなければオンのまま）。
export async function loadSoundSetting() {
  try {
    const value = await readSetting('sound');
    if (typeof value === 'boolean' && value !== enabled) {
      enabled = value;
      listeners.forEach((l) => l());
    }
  } catch {
    /* 保存領域が使えない場合は、オンのまま。 */
  }
}

// 音の高さ（Hz）
const C5 = 523.25,
  E5 = 659.25,
  G5 = 783.99,
  C6 = 1046.5,
  A4 = 440,
  F4 = 349.23;

interface Note {
  freq: number;
  at: number; // 鳴らし始め（秒）
  length: number; // 長さ（秒）
  type?: OscillatorType;
  volume?: number;
  slideTo?: number; // 音の高さを、この高さまで動かす
}
// 種類ごとの音。◎ は明るく上がる、○ は軽く2つ、△ はやさしく下がる（責める音にしない）。
const sounds: Record<SoundKind, Note[]> = {
  tap: [{ freq: 1200, at: 0, length: 0.05, type: 'sine', volume: 0.12 }],
  move: [
    {
      freq: 520,
      at: 0,
      length: 0.08,
      type: 'triangle',
      volume: 0.2,
      slideTo: 380,
    },
  ],
  great: [
    { freq: C5, at: 0, length: 0.12, type: 'triangle' },
    { freq: E5, at: 0.09, length: 0.12, type: 'triangle' },
    { freq: G5, at: 0.18, length: 0.12, type: 'triangle' },
    { freq: C6, at: 0.27, length: 0.35, type: 'triangle' },
  ],
  good: [
    { freq: E5, at: 0, length: 0.12, type: 'triangle' },
    { freq: G5, at: 0.11, length: 0.25, type: 'triangle' },
  ],
  try: [
    { freq: A4, at: 0, length: 0.16, type: 'sine', volume: 0.2 },
    { freq: F4, at: 0.15, length: 0.3, type: 'sine', volume: 0.2 },
  ],
};

export function playSound(kind: SoundKind) {
  if (!enabled || typeof window === 'undefined') return;
  // テストで、どの音を鳴らそうとしたかを確かめるための記録（画面には出ない）。
  document.documentElement.dataset.lastSound = kind;
  if (!window.AudioContext) return;
  try {
    // ブラウザは、ユーザーの操作のあとでないと音を出せない。最初に鳴らすときに作る。
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime + 0.01;
    for (const n of sounds[kind]) {
      const osc = context.createOscillator(),
        gain = context.createGain();
      osc.type = n.type ?? 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.at);
      if (n.slideTo)
        osc.frequency.exponentialRampToValueAtTime(
          n.slideTo,
          now + n.at + n.length,
        );
      // 「プツッ」と鳴らないよう、すばやく大きくして、なめらかに小さくする。
      const peak = n.volume ?? 0.25;
      gain.gain.setValueAtTime(0.0001, now + n.at);
      gain.gain.exponentialRampToValueAtTime(peak, now + n.at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.length);
      osc.connect(gain).connect(context.destination);
      osc.start(now + n.at);
      osc.stop(now + n.at + n.length + 0.02);
    }
  } catch {
    /* 音が出せない環境では何もしない。 */
  }
}

// ボタンなどを押したときの操作音。data-sound="none" の要素（結果の音が鳴るボタン）は鳴らさない。
export function installTapSound() {
  const click = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const el = target.closest(
      'button, a[href], summary, input[type="checkbox"], input[type="radio"], label, select',
    );
    if (!el || el.closest('[data-sound="none"]')) return;
    // ラベルを押すと中のチェックボックスにも click が届くので、2回鳴らさない。
    if (el.tagName === 'LABEL' && el.querySelector('input')) return;
    playSound('tap');
  };
  document.addEventListener('click', click, true);
  return () => document.removeEventListener('click', click, true);
}
