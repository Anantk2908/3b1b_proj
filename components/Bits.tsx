import { AnimatePresence, motion, useInView, type HTMLMotionProps } from 'motion/react';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { drawRig, drawScene, findRig, posterTime } from '../engine/draw.ts';
import type { Film, Palette, Role, Scene } from '../engine/types.ts';
import { H, W } from '../engine/types.ts';
import { useCanvas } from '../hooks/useCanvas.ts';
import { useFeel } from '../hooks/useFeel.tsx';

/** A button that gives a little when touched. The border does most of the talking. */
export function Press({ tone = 'quiet', className = '', ...rest }: HTMLMotionProps<'button'> & { tone?: 'loud' | 'quiet' | 'bare' }) {
  const { still } = useFeel();
  const off = rest.disabled || still;
  return <motion.button type="button" whileHover={off ? undefined : { scale: 1.025 }} whileTap={off ? undefined : { scale: 0.955 }} {...rest} className={`press press-${tone} ${className}`} />;
}

/** Comes up like a page in a pop-up book the first time it is seen. Children with `Rise` follow one after another. */
export function Reveal({ children, className, gap = 0.07 }: { children: ReactNode; className?: string; gap?: number }) {
  const ref = useRef<HTMLDivElement>(null), seen = useInView(ref, { once: true, margin: '0px 0px -14% 0px' });
  return <motion.div ref={ref} className={className} initial="down" animate={seen ? 'up' : 'down'} variants={{ up: { transition: { staggerChildren: gap } } }}>{children}</motion.div>;
}
export function Rise({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const { still, move } = useFeel();
  return <motion.div className={className} style={{ transformPerspective: 900, transformOrigin: '50% 100%', ...style }}
    variants={{ down: still ? { opacity: 0 } : { opacity: 0, y: 46, rotateX: -58 }, up: { opacity: 1, y: 0, rotateX: 0, transition: still ? { duration: 0.2 } : move } }}>{children}</motion.div>;
}

/** The top of a section, cut by hand rather than ruled. */
export function Cut({ ink, seed = 0 }: { ink: string; seed?: number }) {
  const pts = Array.from({ length: 13 }, (_, i) => 26 + 15 * Math.sin(i * 1.7 + seed) + 9 * Math.sin(i * 0.8 + seed * 2.3));
  const d = pts.slice(1).reduce((s, y, i) => `${s}C${i * 120 + 60} ${pts[i]} ${i * 120 + 60} ${y} ${(i + 1) * 120} ${y}`, `M0 ${pts[0]}`);
  return <svg className="cut" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden style={{ color: ink }}><path d={`${d}V61H0Z`} fill="currentColor" /></svg>;
}

/** The shape of what is coming, breathing gently. Never a spinner. */
export function Ghost({ w = '100%', h = 16, r = 8, order = 0, style }: { w?: number | string; h?: number | string; r?: number; order?: number; style?: CSSProperties }) {
  return <span className="ghost" aria-hidden style={{ width: w, height: h, borderRadius: r, animationDelay: `${order * 0.14}s`, ...style }} />;
}

/** One frame of a scene. It plays, and its layers part, while the pointer is over it. */
export function Frame({ film, scene, playing = false, lean }: { film: Pick<Film, 'rigs' | 'palette'>; scene: Scene; playing?: boolean; lean?: { x: number; y: number } | null }) {
  const { still } = useFeel(), since = useRef(0), tilt = useRef({ x: 0, y: 0 });
  const run = playing && !still;
  const ref = useCanvas((g, { w }, t, dt) => {
    if (!run) since.current = 0; else if (!since.current) since.current = t;
    const goal = run && lean ? lean : { x: 0, y: 0 }, k = 1 - Math.exp(-dt * 9);
    tilt.current.x += (goal.x - tilt.current.x) * k; tilt.current.y += (goal.y - tilt.current.y) * k;
    const s = w / W;
    g.scale(s, s);
    const shifted = { ...scene, camera: scene.camera.length ? scene.camera.map((c) => ({ ...c, x: c.x + tilt.current.x * 130, y: c.y + tilt.current.y * 60 })) : [{ beat: 0, at: 0, dur: 0.05, x: W / 2 + tilt.current.x * 130, y: H / 2 + tilt.current.y * 60, zoom: 1.04 }] };
    drawScene(g, film, shifted, posterTime(scene) + (run ? t - since.current : 0));
  }, run, [scene, film.palette, film.rigs]);
  return <canvas ref={ref} className="frame" role="img" aria-label={`A still from ${scene.title}`} />;
}

export const CREW: Record<Role, { name: string; does: string; tint: string; holds: string }> = {
  researcher: { name: 'Researcher', does: 'Reads the web and keeps the links', tint: 'cool', holds: 'book' },
  writer: { name: 'Writer', does: 'Turns the notes into a story', tint: 'sun', holds: 'bulb' },
  director: { name: 'Art director', does: 'Picks the place, the light and the colours', tint: 'far', holds: 'magnet' },
  illustrator: { name: 'Illustrator', does: 'Cuts out whatever the story still needs', tint: 'leaf', holds: 'flower' },
  animator: { name: 'Animator', does: 'Puts everything on its mark and moves it', tint: 'hot', holds: 'gear' },
  critic: { name: 'Critic', does: 'Watches the frames and sends bad ones back', tint: 'haze', holds: 'telescope' },
  editor: { name: 'Editor', does: 'Makes the change you ask for', tint: 'mid', holds: 'flask' },
  narrator: { name: 'Narrator', does: 'Reads it aloud', tint: 'paper', holds: 'clock' },
};

/** A crew member. Asleep on their feet until there is work, then hopping. */
export function Hand({ role, palette, awake, size = 72 }: { role: Role; palette: Palette; awake: boolean; size?: number }) {
  const { still } = useFeel(), lift = useRef(0), who = CREW[role];
  const ref = useCanvas((g, { w, h }, t, dt) => {
    lift.current += ((awake ? 1 : 0) - lift.current) * (1 - Math.exp(-dt * 6));
    const beat = still ? 0 : Math.abs(Math.sin(t * 6.2 + role.length)), up = lift.current, squash = 1 + (beat - 0.5) * 0.14 * up;
    g.save();
    g.translate(w * 0.42, h * 0.98 - beat * h * 0.13 * up);
    g.scale(2 - squash, squash);
    g.rotate(up ? Math.sin(t * 3.1) * 0.05 * up : 0);
    g.translate(0, -h * 0.4);
    drawRig(g, findRig(null, 'critter')!, palette, h * 0.8, still ? 1 : awake ? t : 0.08, who.tint);
    g.translate(w * 0.32, h * 0.1); g.rotate(up * Math.sin(t * 7) * 0.2);
    drawRig(g, findRig(null, who.holds)!, palette, h * 0.32, t);
    g.restore();
  }, !still, [palette, awake]);
  return <canvas ref={ref} aria-hidden style={{ width: size, height: size * 1.2, display: 'block' }} />;
}

export type Notice = { id: number; text: string; undo?: () => void };
export function Notices({ items, drop }: { items: Notice[]; drop: (id: number) => void }) {
  return (
    <div className="notices" role="status" aria-live="polite">
      <AnimatePresence>
        {items.map((n) => (
          <motion.div key={n.id} layout className="notice" initial={{ opacity: 0, y: 40, rotate: -4 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, y: 30, transition: { duration: 0.15 } }}>
            <span>{n.text}</span>
            {n.undo && <Press tone="bare" onClick={() => { n.undo!(); drop(n.id); }}>Undo</Press>}
            <Press tone="bare" aria-label="Dismiss" onClick={() => drop(n.id)}><Icon name="close" /></Press>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

const ICONS = {
  play: 'M7 4.5v15l13-7.500z', pause: 'M6 4.500h4.500v15H6zM13.500 4.500H18v15h-4.500z', close: 'M6.200 4.300L12 10.100l5.800-5.800 1.900 1.900L13.900 12l5.800 5.800-1.900 1.900L12 13.900l-5.800 5.800-1.900-1.900L10.100 12 4.300 6.200z',
  back: 'M10.500 4.500l2 2L8.300 10.700H20v2.700H8.300l4.200 4.100-2 2L3 12z', plus: 'M10.500 4.500h3v6h6v3h-6v6h-3v-6h-6v-3h6z', minus: 'M4.500 10.500h15v3h-15z',
  flip: 'M10.700 4v16L3 18zM13.300 4L21 18l-7.700 2z', bin: 'M9 3h6l1 2h4v2.500H4V5h4zM5.500 9h13l-1 12h-11z', send: 'M3 4l18 8-18 8 3-8zM7 11h7v2H7z', undo: 'M9.500 4v4.500H14a6 6 0 010 12H7V18h7a3.300 3.300 0 000-6.800H9.500V16L3 10z',
  save: 'M10.500 3h3v8.500l3.300-3.300 2 2L12 17l-6.800-6.800 2-2 3.300 3.300zM4 18.500h16V21H4z', gear: 'M10.300 2h3.400l.5 2.700 2 .8 2.300-1.500 2.400 2.400-1.500 2.300.8 2 2.700.5v3.400l-2.700.5-.8 2 1.500 2.300-2.400 2.400-2.300-1.500-2 .8-.5 2.700h-3.400l-.5-2.700-2-.8-2.300 1.500-2.400-2.400 1.500-2.300-.8-2L1.100 13.600v-3.400l2.700-.5.8-2L3.100 5.400l2.400-2.400 2.300 1.500 2-.8zM12 8.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7z',
} as const;
export function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden><path d={ICONS[name]} /></svg>;
}
export const money = (n: number) => (n === 0 ? '$0' : n < 0.01 ? 'under 1¢' : n < 1 ? `${Math.round(n * 100)}¢` : `$${n.toFixed(2)}`);
