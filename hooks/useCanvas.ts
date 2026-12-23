import { useEffect, useRef, type RefObject } from 'react';
import type { Ctx } from '../engine/sets.ts';

type Draw = (g: Ctx, size: { w: number; h: number; dpr: number }, t: number, dt: number) => void;

/**
 * A canvas that sizes itself, sharpens for the screen, and only runs while it is visible.
 * `live` false draws once per change instead of every frame.
 */
export function useCanvas(draw: Draw, live: boolean, deps: unknown[] = []): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null), latest = useRef(draw), ask = useRef<() => void>(() => {});
  latest.current = draw;

  useEffect(() => {
    const el = ref.current, g = el?.getContext('2d');
    if (!el || !g) return;
    let frame = 0, seen = true, last = 0;
    const paint = (now: number) => {
      frame = 0;
      const dpr = Math.min(2, window.devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
      if (w && h) {
        const [W, H] = [Math.round(w * dpr), Math.round(h * dpr)];
        if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, w, h);
        latest.current(g, { w, h, dpr }, now / 1000, last ? Math.min(0.05, (now - last) / 1000) : 1 / 60);
        last = now;
      }
      if (live && seen) next();
    };
    const next = () => { if (!frame) frame = requestAnimationFrame(paint); };
    ask.current = next;
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = 0; if (seen) next(); }, { rootMargin: '80px' });
    const grow = new ResizeObserver(next);
    watch.observe(el); grow.observe(el);
    void document.fonts.ready.then(next); // labels need the real typeface
    next();
    return () => { cancelAnimationFrame(frame); watch.disconnect(); grow.disconnect(); };
  }, [live]);

  useEffect(() => ask.current(), deps); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}
