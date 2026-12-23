import type { Cue, Film, Scene } from './types.ts';

/** Everything here is a pure function of time, so a film can be scrubbed, stilled and exported frame by frame. */

export const TAIL = 0.7; // breath after the last line
export const CROSS = 0.55; // length of a transition

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (u: number) => { const k = clamp(u); return k * k * (3 - 2 * k); };
export const glide = (u: number) => { const k = clamp(u); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; };

/** Closed-form step response of a damped spring: 0 at rest, settles on 1. `t` in seconds. */
export function spring(t: number, stiffness = 170, damping = 15): number {
  if (t <= 0) return 0;
  const w = Math.sqrt(stiffness);
  const z = damping / (2 * w);
  if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
}

export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Reading time until real narration exists: about 2.5 words a second. */
export const readingTime = (say: string) =>
  clamp(say.trim().split(/\s+/).filter(Boolean).length / 2.5 + 0.35, 1.6, 16);

export const sceneLength = (s: Scene) => s.beats.reduce((n, b) => n + b.sec, 0) + TAIL;
export const filmLength = (f: Pick<Film, 'scenes'>) => f.scenes.reduce((n, s) => n + sceneLength(s), 0);

export function beatStart(s: Scene, index: number): number {
  let t = 0;
  for (let i = 0; i < Math.min(index, s.beats.length); i++) t += s.beats[i].sec;
  return t;
}
export function cueTime(s: Scene, c: Cue): number {
  const i = clamp(Math.round(c.beat), 0, Math.max(0, s.beats.length - 1));
  return beatStart(s, i) + clamp(c.at) * (s.beats[i]?.sec ?? 0);
}
export function beatAt(s: Scene, t: number): number {
  let end = 0;
  for (let i = 0; i < s.beats.length; i++) {
    end += s.beats[i].sec;
    if (t < end) return i;
  }
  return Math.max(0, s.beats.length - 1);
}
export function sceneAt(f: Pick<Film, 'scenes'>, t: number): { index: number; local: number; start: number } {
  let start = 0;
  for (let i = 0; i < f.scenes.length; i++) {
    const len = sceneLength(f.scenes[i]);
    if (t < start + len || i === f.scenes.length - 1) return { index: i, local: Math.max(0, t - start), start };
    start += len;
  }
  return { index: 0, local: 0, start: 0 };
}
