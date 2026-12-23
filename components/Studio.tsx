import { AnimatePresence, motion, Reorder, useTransform } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Shared } from '../App.tsx';
import { PALETTES } from '../engine/color.ts';
import { cameraAt, drawFilm, drawScene, findRig, fromScreen, hitActor, isText, poseActor, posterTime, textPlace } from '../engine/draw.ts';
import { readTopic } from '../engine/library.ts';
import { SAMPLE } from '../engine/sample.ts';
import type { Ctx } from '../engine/sets.ts';
import { readingTime, sceneAt, sceneLength } from '../engine/time.ts';
import { ROLES, SETS, W, type Actor, type Film, type Scene, type SetKind } from '../engine/types.ts';
import { useCanvas } from '../hooks/useCanvas.ts';
import { useFeel } from '../hooks/useFeel.tsx';
import { readerOf, type Reader, type Voice } from '../engine/voices.ts';
import { api, call, useFilm, withScene, type SpeechModel } from '../services/api.ts';
import { reading } from '../services/cost.ts';
import { exportFilm } from '../services/exporter.ts';
import { usePlayer, type Player } from '../services/player.ts';
import { CREW, Frame, Ghost, Icon, money, Press } from './Bits.tsx';
import { LiveStage } from './LiveStage.tsx';
import { Casting } from './Voices.tsx';
import { Crew } from './Workshop.tsx';

const shift = (a: Actor, dx: number, dy: number): Actor => ({ ...a, x: a.x + dx, y: a.y + dy, moves: a.moves.map((m) => ({ ...m, x: m.x == null ? m.x : m.x + dx, y: m.y == null ? m.y : m.y + dy })) });
const grow = (a: Actor, k: number): Actor => ({ ...a, size: a.size * k, moves: a.moves.map((m) => ({ ...m, size: m.size == null ? m.size : m.size * k })) });
const settled = (s: Scene) => s.stage === 'ready' || s.stage === 'failed';

/** Which actor the person is talking about, going by the first word that names one. */
function mentioned(film: Film, scene: Scene, words: string): Actor | null {
  const said = words.toLowerCase().match(/[a-z0-9]+/g) ?? [], rigs = new Map(readTopic(words).map((m) => [m.word, m.rig]));
  for (const w of said) {
    if (w.length < 3 || ['label', 'make', 'bigger', 'smaller', 'move', 'the', 'and', 'text'].includes(w)) continue;
    const stem = w.replace(/s$/, '');
    const hit = scene.actors.find((a) => a.art === rigs.get(w) || a.id.split('-').some((p) => p.replace(/s$/, '') === stem) || (findRig(film, a.art)?.name ?? '').toLowerCase().split(' ').includes(stem) || (a.text ?? '').toLowerCase().split(/\W+/).includes(w));
    if (hit) return hit;
  }
  return null;
}

type Save = (sceneId: string, change: (s: Scene) => Scene, patch: (s: Scene) => object) => void;

/* ---------- the stage ---------- */

function Stage({ film, player, nudge, picked, pick, save }: { film: Film; player: Player; nudge: string | null; picked: string | null; pick: (id: string | null) => void; save: Save }) {
  const { still } = useFeel(), [over, setOver] = useState<string | null>(null), pen = useRef<Ctx | null>(null), wiggle = useRef({ id: '', at: 0 });
  const [drag, setDrag] = useState<{ id: string; x0: number; y0: number; dx: number; dy: number } | null>(null);
  const scene = film.scenes[player.spot.scene], open = !!scene && settled(scene) && !player.playing;
  const seen = useMemo(() => (drag && scene ? withScene(scene.id, (s) => ({ ...s, actors: s.actors.map((a) => (a.id === drag.id ? shift(a, drag.dx, drag.dy) : a)) }))(film) : film), [film, drag, scene]);

  // Before it is played, a film shows its first scene fully set and not the empty stage it opens on.
  const clock = () => (!player.playing && player.now() === 0 && film.scenes[0]?.actors.length ? Math.min(posterTime(film.scenes[0]), sceneLength(film.scenes[0]) - 0.8) : player.now());

  const ref = useCanvas((g, { w }, t) => {
    pen.current = g;
    g.scale(w / W, w / W);
    const { index, local } = sceneAt(seen, clock());
    // While you type a name, the thing you named waves back.
    if (nudge !== wiggle.current.id) wiggle.current = { id: nudge ?? '', at: t };
    const age = t - wiggle.current.at, target = nudge && !player.playing ? nudge : null;
    if (!target) drawFilm(g, seen, clock()); else drawFilmWith(g, seen, clock(), target, still ? 0 : Math.sin(age * 19) * Math.exp(-age * 2.2));
    const mark = open ? drag?.id ?? over ?? picked : null, a = mark ? seen.scenes[index]?.actors.find((x) => x.id === mark) : null;
    if (a && !a.copies) {
      const sc = seen.scenes[index], cam = cameraAt(sc, local), z = 1 + (cam.zoom - 1) * Math.min(1.6, a.depth), o = fromScreen(cam, a.depth, 0, 0), pose = poseActor(sc, a, local);
      const q = isText(a.art) ? textPlace(g, sc, a, pose, cam, local) : null, x = q ? q.x : (pose.x - o.x) * z, y = q ? q.y : (pose.y - o.y) * z;
      g.strokeStyle = film.palette.sun; g.lineWidth = 5; g.setLineDash([18, 14]); g.lineDashOffset = still ? 0 : -t * 30;
      g.beginPath(); if (q) g.roundRect(x - q.w / 2 - 14, y - q.h / 2 - 14, q.w + 28, q.h + 28, 30); else g.arc(x, y, Math.max(46, pose.size * z * 0.62), 0, 7); g.stroke(); g.setLineDash([]);
    }
  }, player.playing || !!nudge || !!over || !!picked || !!drag || film.stage === 'working', [seen, player.spot, over, picked]);

  // Scrubbing moves the clock without a render, so the picture listens for it.
  const [, redraw] = useState(0);
  useEffect(() => player.progress.on('change', () => { if (!player.playing) redraw((n) => n + 1); }), [player.progress, player.playing]);

  const at = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.width) * W }; };
  const local = () => sceneAt(film, clock()).local;
  const inWorld = (a: Actor, p: { x: number; y: number }) => fromScreen(cameraAt(scene, local()), a.depth, p.x, p.y);
  const chosen = open && picked ? scene.actors.find((a) => a.id === picked) : null;
  const change = (f: (a: Actor) => Actor) => { if (chosen) save(scene.id, (s) => ({ ...s, actors: s.actors.map((a) => (a.id === chosen.id ? f(a) : a)) }), (s) => ({ actors: s.actors })); };

  return (
    <div className="stage" data-over={!!over}>
      <canvas ref={ref} role="img" aria-label={scene ? `${scene.title}. ${scene.intent}` : 'The stage'}
        onPointerMove={(e) => {
          const p = at(e);
          if (drag) { const a = scene.actors.find((x) => x.id === drag.id); if (a) { const q = inWorld(a, p); setDrag({ ...drag, dx: q.x - drag.x0, dy: q.y - drag.y0 }); } return; }
          if (open && pen.current) setOver(hitActor(pen.current, film, scene, local(), p.x, p.y)?.id ?? null);
        }}
        onPointerLeave={() => { if (!drag) setOver(null); }}
        onPointerDown={(e) => {
          if (!open || !pen.current) return;
          const p = at(e), a = hitActor(pen.current, film, scene, local(), p.x, p.y);
          pick(a?.id ?? null);
          if (a) { e.currentTarget.setPointerCapture(e.pointerId); const q = inWorld(a, p); setDrag({ id: a.id, x0: q.x, y0: q.y, dx: 0, dy: 0 }); }
        }}
        onPointerUp={() => {
          if (!drag) { if (!open) player.pause(); return; }
          const d = drag; setDrag(null);
          if (Math.hypot(d.dx, d.dy) > 3) save(scene.id, (s) => ({ ...s, actors: s.actors.map((a) => (a.id === d.id ? shift(a, d.dx, d.dy) : a)) }), (s) => ({ actors: s.actors }));
        }}
        onPointerCancel={() => setDrag(null)} />
      <AnimatePresence>
        {chosen && !drag && (
          <motion.div className="handles" initial={{ y: 20, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 12, opacity: 0, transition: { duration: 0.12 } }}>
            <b>{chosen.id.replace(/-/g, ' ')}</b>
            <Press tone="bare" aria-label="Smaller" onClick={() => change((a) => grow(a, 1 / 1.15))}><Icon name="minus" /></Press>
            <Press tone="bare" aria-label="Bigger" onClick={() => change((a) => grow(a, 1.15))}><Icon name="plus" /></Press>
            <Press tone="bare" aria-label="Flip" onClick={() => change((a) => ({ ...a, flip: !a.flip }))}><Icon name="flip" /></Press>
            <Press tone="bare" aria-label="Remove" onClick={() => { save(scene.id, (s) => ({ ...s, actors: s.actors.filter((a) => a.id !== chosen.id) }), (s) => ({ actors: s.actors })); pick(null); }}><Icon name="bin" /></Press>
          </motion.div>
        )}
      </AnimatePresence>
      {scene && !scene.actors.length && <div className="stage-ghosts"><Ghost w="19%" h="44%" r={999} order={0} /><Ghost w="26%" h="54%" r={40} order={1} /><Ghost w="14%" h="30%" r={999} order={2} /></div>}
    </div>
  );
}

function drawFilmWith(g: Ctx, film: Film, t: number, id: string, amount: number) { const { index, local } = sceneAt(film, t); if (film.scenes[index]) drawScene(g, film, film.scenes[index], local, { nudge: { id, amount } }); }

/* ---------- time ---------- */

function Track({ film, player, onUse }: { film: Film; player: Player; onUse: () => void }) {
  const bar = useRef<HTMLDivElement>(null), held = useRef(false), left = useTransform(player.progress, (v) => `${v * 100}%`);
  const go = (e: React.PointerEvent) => { const r = bar.current!.getBoundingClientRect(); player.seek(((e.clientX - r.left) / r.width) * player.length); };
  return (
    <div className="track" ref={bar} role="slider" tabIndex={0} aria-label="Position in the film" aria-valuemin={0} aria-valuemax={Math.round(player.length)} aria-valuenow={Math.round(player.now())}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = true; onUse(); go(e); }} onPointerMove={(e) => { if (held.current) go(e); }} onPointerUp={() => { held.current = false; }}
      onKeyDown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageDown: -5, PageUp: 5 }[e.key]; if (d) { e.preventDefault(); onUse(); player.seek(player.now() + d); } }}>
      {film.scenes.map((s, i) => <i key={s.id} style={{ flexGrow: sceneLength(s) }} data-on={i === player.spot.scene} />)}
      <motion.b style={{ left }} />
    </div>
  );
}

/* ---------- one scene's words, and asking for changes ---------- */

function Lines({ scene, player, index, save, locked, onUse }: { scene: Scene; player: Player; index: number; save: Save; locked: boolean; onUse: () => void }) {
  const { still } = useFeel();
  return (
    <ol className="lines">
      {scene.beats.map((b, i) => (
        <motion.li key={b.id} data-on={player.spot.scene === index && player.spot.beat === i} animate={{ x: !still && player.playing && player.spot.beat === i ? 8 : 0 }}>
          <button type="button" aria-label={`Go to line ${i + 1}`} onClick={() => { onUse(); player.toScene(index, i); }}>{b.sec.toFixed(1)}s</button>
          <textarea key={b.say} defaultValue={b.say} rows={1} disabled={locked} aria-label={`Line ${i + 1}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') { e.currentTarget.value = b.say; e.currentTarget.blur(); } }}
            onBlur={(e) => {
              const say = e.currentTarget.value.trim();
              if (!say) { e.currentTarget.value = b.say; return; }
              if (say !== b.say) save(scene.id, (s) => ({ ...s, beats: s.beats.map((x) => (x.id === b.id ? { id: x.id, say, sec: readingTime(say) } : x)) }), (s) => ({ beats: s.beats.map(({ id, say: words }) => ({ id, say: words })) }));
            }} />
        </motion.li>
      ))}
    </ol>
  );
}

function Export({ film, tell, onClose }: { film: Film; tell: Shared['tell']; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [k, setK] = useState<number | null>(null), stop = useRef<AbortController | null>(null);
  useEffect(() => { box.current?.showModal(); return () => stop.current?.abort(); }, []);
  const go = async (height: 720 | 1080, fps: 30 | 60) => {
    stop.current = new AbortController(); setK(0);
    try {
      const url = URL.createObjectURL(await exportFilm(film, { height, fps, signal: stop.current.signal, onProgress: setK })), a = document.createElement('a');
      a.href = url; a.download = `${film.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'film'}.mp4`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000); tell('Saved to your downloads.'); box.current?.close();
    } catch (e) { if (!stop.current?.signal.aborted) tell((e as Error).message); setK(null); }
  };
  return (
    <dialog ref={box} className="settings small" onClose={onClose} aria-label="Save the film">
      <motion.div className="settings-in" initial={{ y: 60, rotate: 1.5, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }}>
        <div className="settings-top"><h2>Save the film</h2><Press tone="bare" aria-label="Close" onClick={() => box.current?.close()}><Icon name="close" /></Press></div>
        {k === null ? <div className="sizes"><Press onClick={() => void go(1080, 60)}><b>1080p, 60 frames</b><span>For uploading</span></Press><Press onClick={() => void go(720, 30)}><b>720p, 30 frames</b><span>For sending to a friend</span></Press></div>
          : <div className="reel"><div className="reel-strip" role="progressbar" aria-valuenow={Math.round(k * 100)} aria-valuemin={0} aria-valuemax={100}>{Array.from({ length: 24 }, (_, i) => <motion.i key={i} animate={{ scaleY: k * 24 > i ? 1 : 0.24, backgroundColor: k * 24 > i ? 'var(--sun)' : 'var(--haze)' }} />)}</div><p>{Math.round(k * 100)}%. Keep this tab open.</p><Press onClick={() => stop.current?.abort()}>Cancel</Press></div>}
      </motion.div>
    </dialog>
  );
}

/** Choose another narrator for this one film, and have it read again from the top. */
function Recast({ film, now, onRead, onClose }: { film: Film; now: Voice; onRead: (r: Reader) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [pick, setPick] = useState<Reader | null>(readerOf(now) ?? null), [speech, setSpeech] = useState<SpeechModel[]>([]);
  useEffect(() => { box.current?.showModal(); api.models().then((r) => setSpeech(r.speech), () => {}); }, []);
  const chars = film.scenes.flatMap((s) => s.beats).reduce((n, b) => n + b.say.length, 0), cost = (v: Voice) => money(reading(v, speech, chars)), same = !!pick && pick.model === now.model && pick.voice === now.voice;
  return (
    <dialog ref={box} className="settings" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }} aria-label="Change the narrator">
      <motion.div className="settings-in" initial={{ y: 60, rotate: -1.5, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }}>
        <div className="settings-top"><h2>Who should read this film?</h2><Press tone="bare" aria-label="Close" onClick={() => box.current?.close()}><Icon name="close" /></Press></div>
        <Casting palette={film.palette} chosen={pick} onChoose={setPick} price={(v) => (speech.length ? cost(v) : null)} />
        <div className="recast"><p>{same ? 'This is who reads it now.' : 'Every line is read again. The old reading stays until the new one is finished.'}</p><Press tone="loud" disabled={!pick || same} onClick={() => { onRead(pick!); box.current?.close(); }}>{pick && !same ? `Have ${pick.name} read it${speech.length ? `, ${cost(pick)}` : ''}` : 'Pick someone else'}</Press></div>
      </motion.div>
    </dialog>
  );
}

/** What the film has cost so far. Pressed, it says who spent it. */
function Spent({ spend }: { spend: Film['spend'] }) {
  const { still } = useFeel(), el = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false);
  const rows = ROLES.filter((r) => (spend[r] ?? 0) > 0), total = rows.reduce((n, r) => n + spend[r]!, 0);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!el.current?.contains(e.target as Node)) setOpen(false); }, keys = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', away); window.addEventListener('keydown', keys);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', keys); };
  }, [open]);
  if (!rows.length) return null;
  return (
    <div className="spent" ref={el}>
      <Press aria-expanded={open} aria-controls="spent-by" aria-label={`${money(total)} spent so far. Who spent it?`} onClick={() => setOpen(!open)}>{money(total)}<span className="by"> so far</span></Press>
      <AnimatePresence>
        {open && (
          <motion.dl id="spent-by" className="spent-by" initial={still ? false : { opacity: 0, y: -10, rotate: 1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            {rows.map((r) => <div key={r}><dt><i style={{ background: `var(--${CREW[r].tint})` }} />{CREW[r].name}</dt><dd>{money(spend[r]!)}</dd></div>)}
          </motion.dl>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- the page ---------- */

export function Studio({ id, tell, ask, wear, refresh }: Shared & { id: string }) {
  const sample = id === SAMPLE.id, { film, jobs, lost, edit } = useFilm(id, sample ? SAMPLE : undefined);
  const { still } = useFeel(), player = usePlayer(film);
  const [picked, pick] = useState<string | null>(null), [words, setWords] = useState(''), [asking, setAsking] = useState<string | null>(null), [exporting, setExporting] = useState(false), [casting, setCasting] = useState(false), [adding, setAdding] = useState<string | null>(null);
  const [order, setOrder] = useState<string[] | null>(null), wasWorking = useRef(false);
  // The crew's house fills the stage while a film is being made, and sits in a corner of it for anything smaller.
  const [house, setHouse] = useState<'auto' | 'big' | 'small'>('auto'), [wrapping, setWrapping] = useState(false), wrapUp = useRef(0);

  useEffect(() => { if (film) wear(film.palette); }, [film?.palette, wear]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { pick(null); }, [player.spot.scene]);
  useEffect(() => { if (film?.stage === 'working') wasWorking.current = true; else if (wasWorking.current && film) { wasWorking.current = false; void refresh(); if (film.stage === 'ready') { if (house === 'small') tell('That\u2019s a wrap.'); player.seek(0); setWrapping(true); wrapUp.current = window.setTimeout(() => setWrapping(false), 2800); } } }, [film?.stage]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(wrapUp.current), []);
  const crewGone = !(film?.stage === 'working' || jobs.length > 0 || wrapping);
  useEffect(() => { if (crewGone) setHouse('auto'); }, [crewGone]);
  // The house never covers a film that is playing, however the playing was started.
  const toFilm = useCallback(() => setHouse('small'), []);
  useEffect(() => { if (player.playing && !crewGone) toFilm(); }, [player.playing, crewGone, toFilm]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => { if (e.code !== 'Space' || (e.target as HTMLElement).closest('textarea, input, button, select, dialog, a')) return; e.preventDefault(); if (player.playing) player.pause(); else player.play(); };
    window.addEventListener('keydown', keys); return () => window.removeEventListener('keydown', keys);
  }, [player]);

  const trouble = useCallback((e: unknown) => { const { message, status } = e as Error & { status?: number }; if (status === 401) ask(message); else tell(message); }, [ask, tell]);
  const save: Save = useCallback((sceneId, change, patch) => {
    if (!film) return;
    const was = film.scenes.find((s) => s.id === sceneId);
    if (!was) return;
    const put = (to: Scene) => (sample ? Promise.resolve() : call('PUT', `/films/${id}/scenes/${sceneId}`, patch(to)));
    edit(withScene(sceneId, change), () => put(change(was))).then(() => tell('Changed.', () => { edit(withScene(sceneId, () => was), () => put(was)).catch(trouble); }), trouble);
  }, [film, edit, id, sample, tell, trouble]);

  if (lost) return <div className="lost"><h1>{lost}</h1><a className="press press-loud" href="#/">Back to the front</a></div>;
  if (!film) return <div className="studio"><header className="bar"><Ghost w={220} h={26} /></header><div className="desk"><Ghost h="auto" r={20} style={{ aspectRatio: '16 / 9' }} /><div className="side">{[0, 1, 2, 3].map((i) => <Ghost key={i} h={i ? 44 : 30} w={i ? '100%' : '60%'} order={i} />)}</div></div></div>;

  const index = Math.min(player.spot.scene, Math.max(0, film.scenes.length - 1)), scene = film.scenes[index] as Scene | undefined;
  const working = film.stage === 'working', busy = working || jobs.length > 0;
  const named = scene && words ? mentioned(film, scene, words) : null, playable = film.scenes.some((s) => s.actors.length);
  const crewOn = busy || wrapping, big = crewOn && (house === 'big' || (house === 'auto' && (working || wrapping)));
  const sorted = order ? order.map((o) => film.scenes.find((s) => s.id === o)).filter((s): s is Scene => !!s) : film.scenes;

  const send = async () => {
    const wish = words.trim();
    if (!wish || !scene) return;
    if (sample) return tell('This one is a sample, so there is no crew behind it. Make your own and they will do as you say.');
    const was = scene; setWords(''); setAsking(wish); player.pause();
    // The request shows as under way before the server has even heard it.
    try {
      const r = await edit(withScene(scene.id, (s) => ({ ...s, stage: 'revising' })), () => call<{ scene: Scene; reply: string }>('POST', `/films/${id}/scenes/${scene.id}/revise`, { ask: wish }));
      await edit(withScene(was.id, () => r.scene), () => Promise.resolve());
      tell(r.reply, () => { edit(withScene(was.id, () => was), () => call('PUT', `/films/${id}/scenes/${was.id}`, was)).catch(trouble); });
    } catch (e) { await edit(withScene(was.id, () => was), () => Promise.resolve()); setWords((now) => now || wish); trouble(e); } finally { setAsking(null); void refresh(); }
  };
  const addOne = async () => {
    const wish = (adding ?? '').trim();
    if (!wish) return;
    setAdding(null); setAsking(wish);
    try { const r = await call<{ reply: string }>('POST', `/films/${id}/scenes`, { ask: wish, after: film.scenes.length }); tell(r.reply); player.toScene(film.scenes.length); } catch (e) { setAdding(wish); trouble(e); } finally { setAsking(null); void refresh(); }
  };
  const arrange = () => {
    if (!order || order.join() === film.scenes.map((s) => s.id).join()) return setOrder(null);
    const next = order; setOrder(null);
    edit((f) => ({ ...f, scenes: [...f.scenes].sort((a, b) => next.indexOf(a.id) - next.indexOf(b.id)) }), () => (sample ? Promise.resolve() : call('PATCH', `/films/${id}`, { order: next }))).catch(trouble);
  };
  // Gone from the strip at once. The server only hears about it after the chance to undo has passed.
  const discard = (s: Scene) => {
    let undo = () => {};
    const kept = new Error('kept');
    edit((f) => ({ ...f, scenes: f.scenes.filter((x) => x.id !== s.id) }), () => (sample ? Promise.resolve() : new Promise((done, back) => {
      const wait = setTimeout(() => { call('DELETE', `/films/${id}/scenes/${s.id}`).then(done, back); }, 6000);
      undo = () => { clearTimeout(wait); back(kept); };
    }))).catch((e: unknown) => { if (e !== kept) trouble(e); });
    tell(`Removed \u201c${s.title}\u201d.`, sample ? undefined : () => undo());
  };
  const recolour = (name: string) => { edit((f) => ({ ...f, palette: PALETTES[name] }), () => (sample ? Promise.resolve() : call('PATCH', `/films/${id}`, { palette: name }))).catch(trouble); };
  const poke = (path: string) => call('POST', `/films/${id}/${path}`, {}).catch(trouble);
  const voiced = !sample && film.scenes.some((s) => s.beats.some((b) => b.audio)), voice: Voice = film.voice ?? { model: 'hexgrad/kokoro-82m', voice: 'bm_george' };
  const recast = async (r: Reader) => { player.pause(); try { await call('POST', `/films/${id}/narrate`, { model: r.model, voice: r.voice }); tell(`${r.name} has read the whole film.`); } catch (e) { trouble(e); } finally { void refresh(); } };
  const silent = !sample && !busy && playable && film.scenes.some((s) => s.beats.some((b) => !b.audio));

  return (
    <div className="studio">
      <header className="bar">
        <a className="press press-bare" href="#/" aria-label="Back to the front"><Icon name="back" /></a>
        <h1>{film.title}</h1>
        <Spent spend={film.spend} />
        {voiced && <Press disabled={busy} onClick={() => { player.pause(); setCasting(true); }}><span className="by">Read by </span>{readerOf(voice)?.name ?? voice.voice}</Press>}
        {silent && <Press onClick={() => void poke('narrate')}>Read it aloud</Press>}
        <Press tone="loud" disabled={!playable || working} aria-label="Save film" onClick={() => { player.pause(); setExporting(true); }}><Icon name="save" /><span className="by">Save film</span></Press>
      </header>

      <AnimatePresence>
        {(film.stage === 'failed' || film.stage === 'stopped') && (
          <motion.div className="trouble" role="alert" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            <p>{film.stage === 'stopped' ? 'The crew is on a break. Everything they finished is safe.' : film.error}</p><Press tone="loud" onClick={() => void poke('resume')}>Carry on</Press>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="desk">
        <div className="front">
          <div className="boards">
            {big ? <div className="stage" /> : film.scenes.length ? <Stage film={film} player={player} nudge={named?.id ?? null} picked={picked} pick={pick} save={save} /> : <div className="stage waiting"><LiveStage text={film.topic} /><p>{film.topic}</p></div>}
            <AnimatePresence>{crewOn && <Crew key="house" film={film} jobs={jobs} big={big} wrap={wrapping} peek={!wrapping && playable} onGrow={() => { player.pause(); setHouse('big'); }} onShrink={() => setHouse('small')} />}</AnimatePresence>
          </div>
          <div className="controls">
            <Press tone="loud" className="go" aria-label={player.playing ? 'Pause' : 'Play'} disabled={!playable} onClick={() => (player.playing ? player.pause() : player.play())}><Icon name={player.playing ? 'pause' : 'play'} size={22} /></Press>
            {film.scenes.length ? <Track film={film} player={player} onUse={toFilm} /> : <Ghost h={14} r={7} />}
            {working && <Press onClick={() => void poke('stop')}>Stop</Press>}
          </div>
          <p className="caption" aria-live="off">{scene?.beats[player.spot.beat]?.say ?? ' '}</p>
          <div className="strip">
            {film.scenes.length ? (
              <Reorder.Group axis="x" values={sorted.map((s) => s.id)} onReorder={setOrder} className="strip-in" as="ol">
                {sorted.map((s, i) => (
                  <Reorder.Item key={s.id} value={s.id} className="shot" data-on={s.id === scene?.id} drag={working ? false : 'x'} onDragEnd={arrange} initial={still ? false : { opacity: 0, y: 70, rotate: 4 }} animate={{ opacity: 1, y: 0, rotate: 0, transition: { delay: order ? 0 : i * 0.06 } }} whileHover={still ? undefined : { scale: 1.02 }} whileDrag={still ? undefined : { scale: 1.06, rotate: -2.5, zIndex: 5 }}>
                    <button type="button" onClick={() => { player.toScene(film.scenes.indexOf(s)); if (s.actors.length) toFilm(); }} aria-current={s.id === scene?.id}>
                      {s.actors.length ? <Frame film={film} scene={s} /> : <div className="frame blank"><Ghost w="30%" h="52%" r={999} order={i} /><Ghost w="22%" h="34%" r={12} order={i + 1} /></div>}
                      <span>{s.title}</span><small>{{ waiting: 'Waiting', animating: 'Being staged', reviewing: 'With the critic', revising: 'Being fixed', ready: `${Math.round(sceneLength(s))}s`, failed: 'Did not work' }[s.stage]}</small>
                    </button>
                    {!working && settled(s) && film.scenes.length > 1 && <Press tone="bare" className="film-bin" aria-label={`Remove ${s.title}`} onClick={() => discard(s)}><Icon name="bin" size={16} /></Press>}
                  </Reorder.Item>
                ))}
              </Reorder.Group>
            ) : <div className="strip-in">{Array.from({ length: film.options.scenes }, (_, i) => <div key={i} className="shot"><Ghost h="auto" r={12} order={i} style={{ aspectRatio: '16 / 9' }} /><Ghost w="64%" h={14} order={i + 1} style={{ marginTop: 10 }} /></div>)}</div>}
            {!working && !sample && (adding === null ? <Press className="shot add" onClick={() => setAdding('')} disabled={!!asking}><Icon name="plus" size={26} /><span>Add a scene</span></Press>
              : <form className="shot add open" onSubmit={(e) => { e.preventDefault(); void addOne(); }}><textarea autoFocus aria-label="What should the new scene show?" placeholder="What should it show?" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setAdding(null); if (e.key === 'Enter') { e.preventDefault(); void addOne(); } }} /><Press type="submit" tone="loud" disabled={!adding.trim()}>Add</Press></form>)}
          </div>
        </div>

        <aside className="side">
          {scene ? (
            <motion.div key={scene.id} className="side-in" initial={still ? false : { opacity: 0, y: 22, rotate: 0.8 }} animate={{ opacity: 1, y: 0, rotate: 0 }}>
              <h2>{scene.title}</h2>
              <Lines scene={scene} player={player} index={index} save={save} locked={!settled(scene)} onUse={toFilm} />
              <form className="wish" onSubmit={(e) => { e.preventDefault(); void send(); }}>
                <label htmlFor="wish">Ask for a change</label>
                <textarea id="wish" rows={2} value={words} disabled={!!asking || !settled(scene)} maxLength={500} placeholder={scene.actors[0] ? `Make the ${scene.actors[0].id.replace(/-/g, ' ')} bigger` : 'Still being staged'} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
                <div><span aria-live="polite">{asking ? `Working on it: ${asking}` : named ? `You mean the ${named.id.replace(/-/g, ' ')}.` : 'Or grab things on the stage.'}</span><Press type="submit" tone="loud" aria-label="Send" disabled={!words.trim() || !!asking}><Icon name="send" /></Press></div>
              </form>
              <label className="place">Set <select value={scene.set} disabled={!settled(scene)} onChange={(e) => { const set = e.target.value as SetKind; save(scene.id, (s) => ({ ...s, set }), (s) => ({ set: s.set })); }}>{SETS.map((s) => <option key={s}>{s}</option>)}</select></label>
            </motion.div>
          ) : <div className="side-in"><Ghost w="58%" h={30} />{[0, 1, 2].map((i) => <Ghost key={i} h={58} r={12} order={i + 1} />)}<Ghost h={110} r={14} order={4} /></div>}
          <fieldset className="inks"><legend>Colours for the whole film</legend>
            {Object.entries(PALETTES).map(([k, p]) => <motion.button key={k} type="button" title={p.name} aria-label={p.name} aria-pressed={p.name === film.palette.name} onClick={() => recolour(k)} whileHover={still ? undefined : { scale: 1.06 }} whileTap={still ? undefined : { scale: 0.92 }}>{(['night', 'mid', 'sun', 'hot', 'cool'] as const).map((c) => <i key={c} style={{ background: p[c] }} />)}</motion.button>)}
          </fieldset>
          {film.facts.length > 0 && <details className="facts"><summary>{film.facts.length} {film.facts.length === 1 ? 'source' : 'sources'}</summary><ul>{film.facts.map((f) => <li key={f.url + f.claim}>{f.claim} <a href={f.url} target="_blank" rel="noreferrer">{f.source}</a></li>)}</ul></details>}
        </aside>
      </div>


      {casting && <Recast film={film} now={voice} onRead={(r) => void recast(r)} onClose={() => setCasting(false)} />}
      {exporting && <Export film={film} tell={tell} onClose={() => setExporting(false)} />}
    </div>
  );
}
