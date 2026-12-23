import { animate, motion, useMotionValue } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ROLES, type Film, type Role } from '../engine/types.ts';
import { useCanvas } from '../hooks/useCanvas.ts';
import { useFeel } from '../hooks/useFeel.tsx';
import type { Job } from '../services/api.ts';
import { CREW, Press } from './Bits.tsx';
import { ROOM_OF, drawShop, feed, openShop, plain, roomAt, step, type Shop, type Spot } from './House.ts';

/**
 * The crew at work, in a house you can look into. Left alone, the view follows whoever is busy.
 * Small, it is a window in the corner of the stage that opens when pressed.
 */
function Workshop({ film, jobs, small, wrap, onGrow }: { film: Film; jobs: Job[]; small: boolean; wrap: boolean; onGrow: () => void }) {
  const { still } = useFeel(), shop = useRef<Shop | null>(null), [pin, setPin] = useState<Spot | null>(null), [focus, setFocus] = useState<Spot>('house'), shown = useRef<Spot>('house'), lean = useRef({ x: 0, y: 0 });
  const ref = useCanvas((g, { w, h }, _t, dt) => {
    const s = (shop.current ??= openShop());
    feed(s, film, jobs, wrap, still);
    step(s, still ? 0 : dt, { pin: small ? null : pin, small, lean: small ? undefined : lean.current });
    drawShop(g, s, w, h);
    if (s.focus !== shown.current) { shown.current = s.focus; setFocus(s.focus); }
  }, !still, [film, jobs, pin, small, wrap, still]);

  const by = new Map<Role, Job[]>();
  for (const j of jobs) by.set(j.role, [...(by.get(j.role) ?? []), j]);
  const busy = ROLES.filter((r) => by.has(r)), said = (r: Role) => { const mine = by.get(r)!; return `${mine[0].label}${mine.length > 1 ? ` and ${mine.length - 1} more` : ''}`; };
  const front = busy.find((r) => ROOM_OF[r] === focus) ?? busy[0];
  const inside = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (small || !shop.current) return;
    const box = e.currentTarget.getBoundingClientRect(), room = roomAt(shop.current, box.width, e.clientX - box.left, e.clientY - box.top);
    setPin(focus === 'house' ? room : pin && pin !== 'house' ? null : 'house');
  };

  return (
    <div className="shop-in" data-zoom={focus === 'house' ? 'in' : 'out'}>
      <canvas ref={ref} role="img" aria-label={busy.length ? `The studio. ${busy.map((r) => `${CREW[r].name}: ${said(r)}`).join('. ')}.` : 'The studio, between jobs.'} onClick={inside}
        onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); lean.current = { x: (e.clientX - box.left) / box.width - 0.5, y: (e.clientY - box.top) / box.height - 0.5 }; }} onPointerLeave={() => { lean.current = { x: 0, y: 0 }; }} />
      {small ? (
        <button type="button" className="shop-open" aria-label={`The crew at work${front ? `: ${CREW[front].name}, ${said(front)}` : ''}. Open the studio.`} onPointerDown={(e) => { (e.currentTarget.dataset.x = String(e.clientX)); (e.currentTarget.dataset.y = String(e.clientY)); }}
          onClick={(e) => { const { x, y } = e.currentTarget.dataset; if (e.detail === 0 || Math.hypot(e.clientX - Number(x), e.clientY - Number(y)) < 6) onGrow(); }}>
          {front && <span><b>{CREW[front].name}</b> {said(front)}</span>}
        </button>
      ) : (
        <>
          <div className="shop-views">
            <Press aria-pressed={pin === null} onClick={() => setPin(null)}>Follow the crew</Press>
            <Press aria-pressed={pin === 'house'} onClick={() => setPin('house')}>Whole studio</Press>
          </div>
          <div className="slips">
            {busy.map((r) => {
              // Only whoever is on screen says what they are doing. The rest are a name to press.
              const mine = by.get(r)!, on = r === front, tail = plain(mine[0].tail);
              return (
                <button key={r} type="button" className="slip" data-on={on} aria-pressed={pin === ROOM_OF[r]} aria-label={`${CREW[r].name}: ${said(r)}. Look in.`} onClick={() => setPin(pin === ROOM_OF[r] ? null : ROOM_OF[r])}>
                  <i style={{ background: `var(--${CREW[r].tint})` }} /><b>{CREW[r].name}</b>
                  {on ? <span>{said(r)}</span> : mine.length > 1 && <small>{mine.length}</small>}
                  {on && tail && <em aria-hidden>{tail.length > 44 ? `\u2026${tail.slice(-44)}` : tail}</em>}
                </button>
              );
            })}
          </div>
        </>
      )}
      <p className="sr" aria-live="polite">{busy.map((r) => `${CREW[r].name}: ${said(r)}`).join('. ')}</p>
    </div>
  );
}

/**
 * The house on the stage. Big, it is the stage. Small, it is a window that can be dragged out of the
 * way and settles in the nearest corner. Pressing the window opens it again.
 */
export function Crew({ film, jobs, big, wrap, peek, onGrow, onShrink }: { film: Film; jobs: Job[]; big: boolean; wrap: boolean; /** Whether there is a film to go and watch yet. */ peek: boolean; onGrow: () => void; onShrink: () => void }) {
  const { still, move } = useFeel(), x = useMotionValue(0), y = useMotionValue(0), el = useRef<HTMLDivElement>(null), corner = useRef({ right: false, top: false }), [share, setShare] = useState(0.34), letGo = useRef(() => {});
  const home = useCallback(() => {
    const room = el.current?.parentElement;
    if (!room || big) return { x: 0, y: 0 };
    const w = room.clientWidth * share, h = (w * 9) / 16;
    return { x: corner.current.right ? room.clientWidth - w - 12 : 12, y: corner.current.top ? -(room.clientHeight - h - 12) : -12 };
  }, [big, share]);
  useEffect(() => { const to = home(), a = animate(x, to.x, move), b = animate(y, to.y, move); return () => { a.stop(); b.stop(); }; }, [home, move, x, y]);
  useEffect(() => {
    const room = el.current?.parentElement;
    if (!room) return;
    // Only a stage that has really changed size moves the window. The first report is just the size it already is.
    let was = room.clientWidth;
    const fit = new ResizeObserver(() => { if (room.clientWidth === was) return; was = room.clientWidth; setShare(was < 520 ? 0.46 : 0.34); const to = home(); x.jump(to.x); y.jump(to.y); });
    setShare(was < 520 ? 0.46 : 0.34);
    fit.observe(room);
    return () => { fit.disconnect(); letGo.current(); };
  }, [home, x, y]);

  const hold = (e: React.PointerEvent<HTMLDivElement>) => {
    const room = e.currentTarget.parentElement;
    if (big || e.button !== 0 || !room) return;
    const W = room.clientWidth, H = room.clientHeight, w = e.currentTarget.offsetWidth, h = e.currentTarget.offsetHeight, x0 = x.get() - e.clientX, y0 = y.get() - e.clientY;
    const drag = (m: PointerEvent) => { x.set(Math.min(W - w, Math.max(0, x0 + m.clientX))); y.set(Math.max(-(H - h), Math.min(0, y0 + m.clientY))); };
    const drop = () => {
      letGo.current();
      corner.current = { right: x.get() + w / 2 > W / 2, top: -y.get() + h / 2 > H / 2 };
      const to = home(); animate(x, to.x, move); animate(y, to.y, move);
    };
    letGo.current();
    letGo.current = () => { window.removeEventListener('pointermove', drag); window.removeEventListener('pointerup', drop); window.removeEventListener('pointercancel', drop); letGo.current = () => {}; };
    window.addEventListener('pointermove', drag); window.addEventListener('pointerup', drop); window.addEventListener('pointercancel', drop);
  };

  return (
    <motion.div ref={el} className="shop" data-small={!big} style={{ x, y, originX: 0, originY: 1 }} onPointerDown={hold}
      initial={still ? false : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1, width: big ? '100%' : `${share * 100}%` }} exit={{ opacity: 0, scale: 0.5, transition: { duration: 0.22 } }}>
      <Workshop film={film} jobs={jobs} small={!big} wrap={wrap} onGrow={onGrow} />
      {big && peek && <Press className="shop-peek" onClick={onShrink}>{film.stage === 'working' ? 'Watch what\u2019s done' : 'Back to the film'}</Press>}
    </motion.div>
  );
}
