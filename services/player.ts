import { useMotionValue, type MotionValue } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { beatAt, beatStart, clamp, filmLength, sceneAt, sceneLength } from '../engine/time.ts';
import type { Film } from '../engine/types.ts';

/* ---------- narration clips ---------- */

const clips = new Map<string, Promise<AudioBuffer | null>>();
export type Cue = { url: string; at: number };

export function cues(film: Film): Cue[] {
  let start = 0;
  return film.scenes.flatMap((s) => {
    const own = s.beats.flatMap((b, i) => (b.audio ? [{ url: `/api/films/${film.id}/audio/${b.audio}`, at: start + beatStart(s, i) }] : []));
    start += sceneLength(s);
    return own;
  });
}
export function clip(ctx: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
  let hit = clips.get(url);
  if (!hit) {
    hit = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing')))).then((b) => ctx.decodeAudioData(b)).catch(() => { clips.delete(url); return null; });
    clips.set(url, hit);
  }
  return hit;
}

/* ---------- the clock ---------- */

export type Spot = { scene: number; beat: number };
export type Player = {
  playing: boolean; spot: Spot; length: number;
  /** Seconds into the film. Read it inside a draw loop, it does not re-render anything. */
  now: () => number; progress: MotionValue<number>;
  play: () => void; pause: () => void; seek: (t: number) => void; toScene: (i: number, beat?: number) => void;
};

/** The audio clock runs the picture, so the two cannot drift apart. */
export function usePlayer(film: Film | null): Player {
  const [playing, setPlaying] = useState(false), [spot, setSpot] = useState<Spot>({ scene: 0, beat: 0 });
  const progress = useMotionValue(0), length = film ? filmLength(film) : 0;
  const at = useRef(0), from = useRef(0), ctx = useRef<AudioContext | null>(null), nodes = useRef<AudioBufferSourceNode[]>([]), take = useRef(0);
  const live = useRef({ film, length, playing }); live.current = { film, length, playing };

  const now = useCallback(() => (live.current.playing && ctx.current ? clamp(at.current + ctx.current.currentTime - from.current, 0, live.current.length) : at.current), []);
  const hush = () => { take.current++; for (const n of nodes.current) try { n.stop(); } catch { /* already done */ } nodes.current = []; };
  const place = useCallback(() => {
    const { film: f, length: l } = live.current, t = now();
    progress.set(l ? t / l : 0);
    if (!f?.scenes.length) return;
    const { index, local } = sceneAt(f, t), beat = beatAt(f.scenes[index], local);
    setSpot((s) => (s.scene === index && s.beat === beat ? s : { scene: index, beat }));
  }, [now, progress]);

  const pause = useCallback(() => { at.current = now(); hush(); setPlaying(false); place(); }, [now, place]);

  const start = useCallback(async () => {
    const { film: f, length: l } = live.current;
    if (!f || !l) return;
    const c = (ctx.current ??= new AudioContext());
    await c.resume();
    hush();
    const mine = take.current;
    if (at.current >= l - 0.05) at.current = 0;
    const list = cues(f), buffers = await Promise.all(list.map((q) => clip(c, q.url)));
    if (mine !== take.current) return;
    from.current = c.currentTime + 0.04;
    list.forEach((q, i) => {
      const buffer = buffers[i], late = at.current - q.at;
      if (!buffer || late >= buffer.duration) return;
      const n = c.createBufferSource(); n.buffer = buffer; n.connect(c.destination);
      n.start(from.current + Math.max(0, -late), Math.max(0, late)); nodes.current.push(n);
    });
    setPlaying(true);
  }, []);

  const seek = useCallback((t: number) => {
    const was = live.current.playing;
    at.current = clamp(t, 0, Math.max(0, live.current.length - 0.01));
    if (was) { hush(); from.current = ctx.current!.currentTime; void start(); }
    place();
  }, [place, start]);
  const toScene = useCallback((i: number, beat = 0) => {
    const f = live.current.film;
    if (!f?.scenes[i]) return;
    // A little way in, so you land on a picture and not on the end of a transition.
    seek(f.scenes.slice(0, i).reduce((n, s) => n + sceneLength(s), 0) + beatStart(f.scenes[i], beat) + (live.current.playing ? 0 : beat ? 0.05 : 0.6));
  }, [seek]);

  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const tick = () => { place(); if (now() >= live.current.length - 0.01) { pause(); return; } id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, now, pause, place]);

  // New narration or a new order changes the timetable: pick it up without losing the place.
  const timetable = film ? film.scenes.map((s) => s.id + s.beats.map((b) => `${b.audio ?? ''}${b.sec.toFixed(2)}`).join()).join('|') : '';
  useEffect(() => { if (live.current.playing) { at.current = now(); void start(); } at.current = Math.min(at.current, live.current.length); place(); }, [timetable, now, place, start]);
  useEffect(() => () => { hush(); void ctx.current?.close(); ctx.current = null; }, []);

  return useMemo(() => ({ playing, spot, length, now, progress, play: () => void start(), pause, seek, toScene }), [playing, spot, length, now, progress, start, pause, seek, toScene]);
}
