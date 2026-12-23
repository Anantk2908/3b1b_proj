import { useEffect, useMemo, useRef } from 'react';
import { inkOn, PALETTES } from '../engine/color.ts';
import { FONT, drawRig, findRig, toDepth, type Camera } from '../engine/draw.ts';
import { readTopic } from '../engine/library.ts';
import { setLayers, type Ctx } from '../engine/sets.ts';
import { hash } from '../engine/time.ts';
import { H, W, type Palette, type SetKind } from '../engine/types.ts';
import { useCanvas } from '../hooks/useCanvas.ts';
import { useFeel } from '../hooks/useFeel.tsx';

/**
 * The front page is a stage. Whatever you type turns up on it. Everything here is a body on a spring,
 * so it can be grabbed, thrown, and knocked about.
 */

const MOOD: Record<SetKind, string> = { space: 'deepfield', ice: 'deepfield', plain: 'deepfield', ocean: 'reef', cells: 'petri', desert: 'ember', city: 'ember', forest: 'meadow', sky: 'picturebook', night: 'deepfield', shore: 'reef', underground: 'picturebook', room: 'picturebook' };
export const paletteFor = (set: SetKind): Palette => PALETTES[MOOD[set]];
const FLOATS: SetKind[] = ['space', 'ocean', 'cells', 'plain'];

export function castFor(text: string): { set: SetKind; cast: { key: string; rig?: string; word: string }[] } {
  const found = readTopic(text), seen = new Set<string>(), cast: { key: string; rig?: string; word: string }[] = [];
  for (const m of found) {
    // A sign belongs to its place in the sentence, so it is repainted as you type and not swapped for a new one.
    const key = m.rig ?? (m.set ? '' : `sign@${m.at}`);
    if (!key || seen.has(m.rig ?? m.word)) continue;
    seen.add(m.rig ?? m.word); cast.push({ key, rig: m.rig, word: m.word });
  }
  // The set follows the last word that has a place, because that is the one just typed.
  return { set: found.findLast((m) => m.set)?.set ?? 'sky', cast: cast.slice(-7) };
}

type Body = { key: string; rig?: string; word: string; x: number; y: number; vx: number; vy: number; rot: number; vr: number; grow: number; vg: number; size: number; gone: boolean; born: number };
type Scenery = { set: SetKind; seed: number; palette: Palette; open: number; ox: number; oy: number };

export function LiveStage({ text, kick = 0, foot = 0, scroll, onSet }: { text: string; kick?: number; /** Pixels along the bottom that something else is sitting on. */ foot?: number; scroll?: { get: () => number }; onSet?: (p: Palette) => void }) {
  const { spring, still } = useFeel();
  const wanted = useMemo(() => castFor(text), [text]);
  const bodies = useRef<Body[]>([]), scenes = useRef<Scenery[]>([]), hold = useRef<{ key: string; dx: number; dy: number } | null>(null);
  const hand = useRef({ x: W / 2, y: H / 2, in: false }), cam = useRef({ x: 0, y: 0, vx: 0, vy: 0 }), hop = useRef(0), view = useRef({ s: 1, ox: 0, oy: 0, span: W });

  const slots = (n: number) => {
    const span = Math.min(W * 0.94, view.current.span * 0.92), floats = FLOATS.includes(wanted.set), ground = Math.min(806, H + 18 - foot / view.current.s);
    return Array.from({ length: n }, (_, i) => {
      const u = n === 1 ? 0.5 : i / (n - 1), crowd = Math.min(1, 4.4 / (n + 1)) * Math.min(1, span / 1000);
      return { x: W / 2 + (u - 0.5) * span * (n === 1 ? 0 : Math.min(0.78, 0.36 + n * 0.1) * (span < 700 ? 0.8 : 1)), y: floats ? Math.min(610, ground - 180) + (i % 2 ? 46 : -40) : ground, size: 330 * Math.max(0.42, crowd), floats };
    });
  };

  useEffect(() => {
    const now = scenes.current.at(-1);
    if (now?.set === wanted.set) return;
    const last = bodies.current.findLast((b) => !b.gone), palette = paletteFor(wanted.set);
    scenes.current = [...scenes.current.slice(-1), { set: wanted.set, seed: 7, palette, open: still || !now ? 1 : 0, ox: last?.x ?? W / 2, oy: last?.y ?? H * 0.6 }];
    onSet?.(palette);
  }, [wanted.set, still, onSet]);

  useEffect(() => {
    for (const b of bodies.current) if (!wanted.cast.some((c) => c.key === b.key)) { if (!b.gone) { b.gone = true; b.vy = -520; b.vr = (Math.random() - 0.5) * 9; } }
    wanted.cast.forEach((c, i) => {
      const live = bodies.current.find((b) => b.key === c.key && !b.gone);
      if (live) { live.word = c.word; return; }
      const slot = slots(wanted.cast.length)[i];
      bodies.current.push({ ...c, x: slot.x + (Math.random() - 0.5) * 120, y: still ? slot.y : slot.floats ? H + 300 : -260, vx: 0, vy: still ? 0 : slot.floats ? -500 : 900, rot: still ? 0 : (Math.random() - 0.5) * 1.2, vr: 0, grow: still ? 1 : 0.5, vg: 0, size: slot.size, gone: false, born: performance.now() });
      if (!still) for (const b of bodies.current) if (b.key !== c.key) { b.vy -= 210; b.vr += (b.x < slot.x ? -1 : 1) * 1.3; }
    });
  }, [wanted, still]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (kick) hop.current = 1; }, [kick]);

  const sign = (g: Ctx, b: Body, pal: Palette, size: number) => {
    const px = Math.min(62, size * 0.22); g.font = `800 ${px}px ${FONT}`;
    const w = g.measureText(b.word).width + px * 1.3, h = px * 1.9, bg = [pal.sun, pal.hot, pal.cool][hash(b.key) % 3];
    g.fillStyle = pal.near; g.beginPath(); g.roundRect(-px * 0.14, -size * 0.1, px * 0.28, size * 0.6, 4); g.fill();
    g.fillStyle = pal.ink; g.globalAlpha *= 0.3; g.beginPath(); g.roundRect(-w / 2, -size * 0.42 + px * 0.16, w, h, px * 0.3); g.fill(); g.globalAlpha /= 0.3;
    g.fillStyle = bg; g.beginPath(); g.roundRect(-w / 2, -size * 0.42, w, h, px * 0.3); g.fill();
    g.fillStyle = inkOn(pal, bg); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.word, 0, -size * 0.42 + h / 2 + px * 0.04);
  };
  const boxOf = (b: Body) => { const rig = b.rig ? findRig(null, b.rig) : null; return { w: b.size * (rig ? Math.max(0.6, rig.w / rig.h) : 1.2), h: b.size }; };

  const ref = useCanvas((g, { w, h }, now, dt) => {
    const s = Math.max(w / W, h / H), t = still ? 2 : now;
    view.current = { s, ox: (w - W * s) / 2, oy: h - H * s, span: w / s };
    g.translate(view.current.ox, view.current.oy); g.scale(s, s);

    // The camera leans with the pointer, and sinks as the page scrolls, so near sheets leave first.
    const p = still ? 0 : (scroll?.get() ?? 0), tx = still || !hand.current.in ? 0 : (hand.current.x / W - 0.5) * 90, ty = still || !hand.current.in ? 0 : (hand.current.y / H - 0.5) * 34, c = cam.current;
    c.vx += ((tx - c.x) * 60 - c.vx * 13) * dt; c.vy += ((ty - c.y) * 60 - c.vy * 13) * dt; c.x += c.vx * dt; c.y += c.vy * dt;
    const camera: Camera = { x: W / 2 + c.x, y: H / 2 + c.y + p * 620, zoom: 1 + p * 0.16 };

    for (const [i, sc] of scenes.current.entries()) {
      if (sc.open < 1) sc.open = Math.min(1, sc.open + dt / 0.75);
      const e = 1 - (1 - sc.open) ** 3;
      g.save();
      if (i > 0 && sc.open < 1) {
        g.fillStyle = sc.palette.sun; g.beginPath(); g.arc(sc.ox, sc.oy, e * 2000, 0, 7); g.fill();
        g.beginPath(); g.arc(sc.ox, sc.oy, Math.max(0, e * 2050 - 90), 0, 7); g.clip();
      }
      for (const l of setLayers(sc.set, sc.seed, sc.palette)) { g.save(); toDepth(g, camera, l.depth); l.draw(g, t); g.restore(); }
      g.restore();
    }
    if (scenes.current.length > 1 && scenes.current[1].open >= 1) scenes.current.shift();
    const pal = scenes.current.at(-1)?.palette ?? PALETTES.picturebook;

    const alive = bodies.current.filter((b) => !b.gone), order = wanted.cast.map((q) => q.key), place = slots(alive.length);
    alive.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    const { stiffness: k, damping: d } = spring;
    hop.current *= Math.exp(-dt * 9);

    g.save(); toDepth(g, camera, 1);
    for (const b of bodies.current) {
      const i = alive.indexOf(b), held = hold.current?.key === b.key;
      if (b.gone) { b.vy += 3600 * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.rot += b.vr * dt; } else {
        const q = place[i], { h: tall } = boxOf(b), goal = held ? { x: hand.current.x + hold.current!.dx, y: hand.current.y + hold.current!.dy } : { x: q.x, y: q.floats ? q.y + (still ? 0 : 12 * Math.sin(t * 1.3 + i * 2)) : q.y - tall / 2 };
        if (still) { b.x = goal.x; b.y = goal.y; b.rot = 0; b.grow = 1; b.size = q.size; } else for (let n = 0; n < 2; n++) { // two small steps stay steady at any stiffness
          const f = dt / 2, kk = held ? 520 : k * 0.62, dd = held ? 34 : d * 0.62;
          b.vx += ((goal.x - b.x) * kk - b.vx * dd) * f; b.vy += ((goal.y - b.y) * kk - b.vy * dd) * f; b.x += b.vx * f; b.y += b.vy * f;
          b.vr += ((held ? b.vx * 0.00035 : 0) - b.rot) * k * 0.5 * f - b.vr * d * 0.34 * f + (held ? 0 : b.vx * 0.0016 * f); b.rot += b.vr * f;
          b.vg += ((1 - b.grow) * k - b.vg * d) * f; b.grow += b.vg * f;
        }
        b.size += (q.size - b.size) * (1 - Math.exp(-dt * 8));
      }
      const lift = b.gone || held ? 0 : hop.current * (18 + (hash(b.key) % 14)), stretch = still ? 0 : Math.max(-0.16, Math.min(0.2, Math.abs(b.vy) * 0.00012 - Math.max(0, b.y - H * 0.8) * 0.0006));
      g.save(); g.translate(b.x, b.y - lift); g.rotate(b.rot); g.scale(Math.max(0, b.grow) * (1 - stretch * 0.6), Math.max(0, b.grow) * (1 + stretch));
      const rig = b.rig ? findRig(null, b.rig) : undefined;
      if (rig) drawRig(g, rig, pal, b.size * Math.min(1, 1.35 * (rig.h / rig.w)), t); else sign(g, b, pal, b.size);
      g.restore();
    }
    g.restore();
    bodies.current = bodies.current.filter((b) => !(b.gone && b.y > H + 700));
  }, !still, [wanted, spring, foot]);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect(), v = view.current;
    return { x: (e.clientX - r.left - v.ox) / v.s, y: (e.clientY - r.top - v.oy) / v.s };
  };
  const under = (x: number, y: number) => bodies.current.findLast((b) => { const q = boxOf(b); return !b.gone && Math.abs(x - b.x) < q.w / 2 && Math.abs(y - b.y) < q.h / 2; });

  return (
    <canvas ref={ref} className="live" aria-hidden
      onPointerMove={(e) => { const q = at(e); hand.current = { ...q, in: true }; if (!hold.current) e.currentTarget.style.cursor = under(q.x, q.y) && !still ? 'grab' : ''; }}
      onPointerLeave={() => { hand.current.in = false; }}
      onPointerDown={(e) => { const q = at(e), b = under(q.x, q.y); if (!b || still) return; e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.style.cursor = 'grabbing'; hand.current = { ...q, in: true }; hold.current = { key: b.key, dx: b.x - q.x, dy: b.y - q.y }; b.vg += 5; }}
      onPointerUp={(e) => { hold.current = null; e.currentTarget.style.cursor = ''; }}
      onPointerCancel={() => { hold.current = null; }} />
  );
}
