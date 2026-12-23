import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Shared } from '../App.tsx';
import { drawScene, posterTime } from '../engine/draw.ts';
import { SAMPLE } from '../engine/sample.ts';
import { readTopic } from '../engine/library.ts';
import { hash, spring as settle } from '../engine/time.ts';
import { W, type Role } from '../engine/types.ts';
import { useCanvas } from '../hooks/useCanvas.ts';
import { FACTORY, useFeel } from '../hooks/useFeel.tsx';
import { api, type Card, type Crew, type Preset, type SpeechModel, type TextModel } from '../services/api.ts';
import { estimate, sameCrew, swapCrew } from '../services/cost.ts';
import { CREW, Cut, Frame, Ghost, Hand, Icon, money, Press, Reveal, Rise } from './Bits.tsx';
import { castFor, LiveStage, paletteFor } from './LiveStage.tsx';

const IDEAS = ['why do volcanoes erupt?', 'could a whale live in space?', 'how does a virus sneak into a cell?', 'what if the moon fell into the ocean?', 'why did the dinosaurs lose?', 'is time older than money?'];

/* ---------- typing on the stage ---------- */

/** Real text in a real field, with each letter painted over it as its own cut-out. */
function Question({ value, onChange, onGo, demo, onWake }: { value: string; onChange: (v: string) => void; onGo: () => void; demo: string | null; onWake: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null), { still } = useFeel();
  const shown = demo ?? value, known = new Set(readTopic(shown).filter((m) => m.rig).map((m) => m.word));
  let n = 0;
  return (
    <div className="question" data-long={shown.length > 46}>
      <div className="letters" aria-hidden>
        {shown.split(/(\s+)/).map((word, w) => {
          if (/^\s*$/.test(word)) { n += word.length; return word; }
          const clean = word.toLowerCase().replace(/[^a-z0-9']/g, '').replace(/'s$/, '');
          return (
            <span key={w} className={known.has(clean) ? 'word known' : 'word'}>
              {[...word].map((c) => {
                const i = n++, lean = (hash(`${c}${i}`) % 7) - 3;
                return <motion.span key={i} className="letter" initial={still ? false : { y: -34, rotate: lean * 7, scale: 0.3 }} animate={{ y: 0, rotate: still ? 0 : lean * 0.7, scale: 1 }}>{c}</motion.span>;
              })}
            </span>
          );
        })}
        {demo !== null && <span className="caret" />}
      </div>
      <textarea ref={field} rows={1} value={value} maxLength={300} spellCheck={false} autoComplete="off" aria-label="What should the film explain?"
        onFocus={onWake} onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onGo(); } }} />
    </div>
  );
}

/** Types example questions into the empty stage until somebody takes over. */
function useDemo(on: boolean) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!on) return;
    let which = 0, at = 0, back = false, id = 0;
    const step = () => {
      const line = IDEAS[which];
      if (!back) { at++; if (at > line.length) { back = true; id = window.setTimeout(step, 2600); return; } } else { at -= 2; if (at <= 0) { at = 0; back = false; which = (which + 1) % IDEAS.length; } }
      setText(line.slice(0, Math.max(0, at)));
      id = window.setTimeout(step, back ? 26 : 62 + Math.random() * 60);
    };
    id = window.setTimeout(step, 700);
    return () => clearTimeout(id);
  }, [on]);
  return text;
}

function Clapper({ onClick, busy, ready }: { onClick: () => void; busy: boolean; ready: boolean }) {
  const { still } = useFeel(), [over, setOver] = useState(false), [down, setDown] = useState(false);
  const open = still ? 0 : busy || down ? 0 : over ? -24 : ready ? -9 : 0;
  const stripes = <>{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${i * 52 + 8} 0h26l-14 22h-26z`} fill="var(--paper)" />)}</>;
  return (
    <motion.button type="button" className="clapper" disabled={busy} onClick={onClick} onPointerEnter={() => setOver(true)} onPointerLeave={() => { setOver(false); setDown(false); }} onPointerDown={() => setDown(true)} onPointerUp={() => setDown(false)} onFocus={() => setOver(true)} onBlur={() => setOver(false)} whileTap={still ? undefined : { y: 4, scale: 0.98 }}>
      <motion.svg className="arm" viewBox="0 0 250 22" preserveAspectRatio="none" aria-hidden animate={{ rotate: open }} style={{ transformOrigin: '3% 90%' }}><rect width="250" height="22" fill="var(--ink)" />{stripes}</motion.svg>
      <span>{busy ? 'Calling the crew' : 'Make this film'}</span>
    </motion.button>
  );
}

/** Which crew is hired, and what they charge. Changing it shows at once and is saved behind the scenes. */
function useCrew(paused: boolean, tell: Shared['tell']) {
  const [crew, setCrew] = useState<Crew | null>(null), [presets, setPresets] = useState<Record<string, Preset>>({}), [models, setModels] = useState<TextModel[]>([]), [speech, setSpeech] = useState<SpeechModel[]>([]), saving = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { if (!paused) api.crew().then((r) => { setCrew(r.crew); setPresets(r.presets); }, () => {}); }, [paused]);
  useEffect(() => { api.models().then((r) => { setModels(r.text); setSpeech(r.speech); }, () => {}); }, []);
  const ids = Object.keys(presets), at = ids.findIndex((id) => crew && sameCrew(crew, presets[id].crew));
  const next = () => { const was = crew, up = presets[ids[(at + ids.length + 1) % ids.length]]?.crew; if (!was || !up) return; const to = swapCrew(was, up); setCrew(to); saving.current = api.saveCrew(to).catch((e: Error) => { setCrew(was); tell(e.message); }); };
  return { name: at < 0 ? 'my own' : `the ${presets[ids[at]].name.toLowerCase()}`, crew, models, speech, next, saved: () => saving.current };
}

function Hero({ tell, ask, wear, keyState, settingsOpen }: Shared) {
  const { still } = useFeel(), section = useRef<HTMLElement>(null), order = useRef<HTMLDivElement>(null), [foot, setFoot] = useState(120);
  useEffect(() => { const o = new ResizeObserver(() => setFoot((order.current?.offsetHeight ?? 90) + 34)); if (order.current) o.observe(order.current); return () => o.disconnect(); }, []);
  const [text, setText] = useState(''), [awake, setAwake] = useState(false), [kick, setKick] = useState(0), [busy, setBusy] = useState(false);
  const [scenes, setScenes] = useState(4), [research, setResearch] = useState(true), [narrate, setNarrate] = useState(true);
  const hired = useCrew(settingsOpen, tell), price = hired.crew && hired.models.length ? estimate(hired.crew, hired.models, hired.speech, { scenes, research, narrate }) : null;
  const demo = useDemo(!awake && !still), shown = awake ? text : still ? IDEAS[0] : demo;
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end start'] });
  const eased = useSpring(scrollYProgress, { stiffness: 220, damping: 34 }), lift = useTransform(eased, [0, 1], [0, still ? 0 : -260]);
  useEffect(() => { if (still) wear(paletteFor(castFor(IDEAS[0]).set)); }, [still, wear]);

  const go = async () => {
    const topic = (awake ? text : '').trim();
    if (topic.length < 3) { setAwake(true); section.current?.querySelector('textarea')?.focus(); return; }
    if (keyState?.key === 'none' || keyState?.key === 'bad') return ask('One thing first: the crew needs an OpenRouter key to work.', () => void start(topic));
    await start(topic);
  };
  const start = async (topic: string) => {
    setBusy(true);
    try { await hired.saved(); const { film } = await api.make(topic, { scenes, research, narrate }); location.hash = `#/film/${film.id}`; } catch (e) {
      setBusy(false);
      if ((e as { status?: number }).status === 401) ask((e as Error).message, () => void start(topic)); else tell((e as Error).message);
    }
  };

  return (
    <section className="hero" ref={section}>
      <LiveStage text={shown} kick={kick} foot={foot} scroll={eased} onSet={wear} />
      <motion.div className="hero-words" style={{ y: lift }}>
        <h1 className="sr">Diorama: type a question and it becomes a short animated film</h1>
        <Question value={text} demo={awake ? null : shown} onWake={() => setAwake(true)} onGo={() => void go()} onChange={(v) => { setText(v); setKick((k) => k + 1); }} />
      </motion.div>
      <div className="order" ref={order}>
          <p>
            A film in{' '}
            <span className="stepper"><button type="button" aria-label="One scene fewer" disabled={scenes <= 2} onClick={() => setScenes((n) => n - 1)}><Icon name="minus" size={14} /></button><AnimatePresence mode="popLayout" initial={false}><motion.b key={scenes} initial={{ y: -14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 14, opacity: 0 }}>{scenes}</motion.b></AnimatePresence><button type="button" aria-label="One scene more" disabled={scenes >= 8} onClick={() => setScenes((n) => n + 1)}><Icon name="plus" size={14} /></button></span>{' '}
            scenes,{' '}
            <Swap on={research} set={setResearch} yes="with the facts looked up" no="from memory" />,{' '}
            <Swap on={narrate} set={setNarrate} yes="read aloud" no="silent" />
            {hired.crew && <>, by <Flip onClick={hired.next}>{`${hired.name} crew`}</Flip></>}.
            {price !== null && <> About <b className="price">{money(price)}</b>.</>}
          </p>
          <Clapper onClick={() => void go()} busy={busy} ready={awake && text.trim().length > 2} />
      </div>
    </section>
  );
}
function Swap({ on, set, yes, no }: { on: boolean; set: (v: boolean) => void; yes: string; no: string }) { return <Flip onClick={() => set(!on)}>{on ? yes : no}</Flip>; }
/** A word in the sentence that turns over when you press it. */
function Flip({ children, onClick }: { children: string; onClick: () => void }) {
  const { still } = useFeel();
  return <motion.button type="button" className="swap" onClick={onClick} whileTap={still ? undefined : { scale: 0.95 }}><AnimatePresence mode="popLayout" initial={false}><motion.span key={children} initial={{ rotateX: 80, opacity: 0 }} animate={{ rotateX: 0, opacity: 1 }} exit={{ rotateX: -80, opacity: 0 }}>{children}</motion.span></AnimatePresence></motion.button>;
}

/* ---------- pulling the set apart ---------- */

const SHEETS: { role: Role; part: string; from: number; to: number; words?: boolean }[] = [
  { role: 'director', part: 'The sky at the back is the art director\u2019s. So are the colours, and everyone else has to stay inside them.', from: -1, to: 0.2 },
  { role: 'illustrator', part: 'The cut-outs come next. If the story needs a gas cloud or a two-headed snake, an illustrator draws one.', from: 0.2, to: 0.5 },
  { role: 'animator', part: 'The animator puts each thing on its mark and cues it to the word it belongs to.', from: 0.5, to: 9 },
  { role: 'writer', part: 'The words are the writer\u2019s, built on what the researcher found and could link to.', from: 0, to: 9, words: true },
];
const SHOT = SAMPLE.scenes[0];

function Sheet({ i, open, lit }: { i: number; open: MotionValue<number>; lit: boolean }) {
  const { still, move } = useFeel(), s = SHEETS[i];
  const ref = useCanvas((g, { w }, t) => { g.scale(w / W, w / W); drawScene(g, SAMPLE, SHOT, posterTime(SHOT) + (still ? 0 : t % 60), s.words ? { onlyText: true } : { min: s.from, max: s.to, hideText: true }); }, !still);
  const z = useTransform(open, [0, 1], [i * 2, i * 150 - 150]);
  return <motion.div className="plate" style={{ z }}><motion.div className="plate-in" animate={{ y: lit ? -26 : 0, outlineColor: lit ? 'var(--sun)' : 'rgb(255 255 255 / 0)' }} transition={move}><canvas ref={ref} aria-hidden /></motion.div></motion.div>;
}

function PullApart() {
  const box = useRef<HTMLElement>(null), { still } = useFeel(), [lit, setLit] = useState(-1);
  const { scrollYProgress } = useScroll({ target: box, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 140, damping: 26 });
  const open = useTransform(smooth, [0.04, 0.3, 0.88, 1], still ? [1, 1, 1, 1] : [0, 1, 1, 0]), rx = useTransform(open, [0, 1], [0, 56]), rz = useTransform(open, [0, 1], [0, -36]), size = useTransform(open, [0, 1], [1, 0.72]);
  useMotionValueEvent(scrollYProgress, 'change', (v) => setLit(still ? -1 : v < 0.24 || v > 0.92 ? -1 : Math.min(3, Math.floor((v - 0.24) / 0.17))));
  return (
    <section className="apart" ref={box} data-still={still}>
      <div className="apart-pin">
        <div className="tower"><motion.div className="tower-in" style={{ rotateX: rx, rotateZ: rz, scale: size }}>{SHEETS.map((_, i) => <Sheet key={i} i={i} open={open} lit={lit === i} />)}</motion.div></div>
        <div className="captions">
          <h2>Four sheets of paper, seven pairs of hands</h2>
          <ol>{SHEETS.map((s, i) => <motion.li key={s.role} animate={{ opacity: still || lit === i || lit === -1 ? 1 : 0.38, x: !still && lit === i ? 14 : 0 }}><b style={{ '--tag': `var(--${CREW[s.role].tint})` } as CSSProperties}>{CREW[s.role].name}</b><p>{s.part}</p></motion.li>)}</ol>
        </div>
      </div>
    </section>
  );
}

function CrewLine() {
  const [on, setOn] = useState<Role | null>(null);
  return (
    <section className="crew-line">
      <Cut ink="var(--dusk)" seed={1} />
      <Reveal className="crew-row">
        {(['researcher', 'writer', 'director', 'illustrator', 'animator', 'critic', 'narrator'] as Role[]).map((r) => (
          <Rise key={r} className="crew-one"><div onPointerEnter={() => setOn(r)} onPointerLeave={() => setOn(null)}><Hand role={r} palette={SAMPLE.palette} awake={on === r} size={96} /><b>{CREW[r].name}</b><p>{CREW[r].does}</p></div></Rise>
        ))}
      </Reveal>
    </section>
  );
}

/* ---------- films ---------- */

export function FilmCard({ card, onRemove }: { card: Card; onRemove?: () => void }) {
  const { still } = useFeel(), [lean, setLean] = useState<{ x: number; y: number } | null>(null);
  const state = { working: 'The crew is on it', ready: `${card.count} scenes`, stopped: 'Paused', failed: 'Needs a hand' }[card.stage];
  return (
    <motion.article className="film" whileHover={still ? undefined : { scale: 1.018 }} whileTap={still ? undefined : { scale: 0.985 }}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setLean({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 }); }} onPointerLeave={() => setLean(null)}>
      <a href={`#/film/${card.id}`}>
        {card.poster ? <Frame film={card} scene={card.poster} playing={!!lean} lean={lean} /> : <div className="frame blank"><Ghost w="38%" h="46%" r={999} order={0} /><Ghost w="20%" h="30%" r={18} order={1} /></div>}
        <h3>{card.title}</h3><p>{state}</p>
      </a>
      {onRemove && <Press tone="bare" className="film-bin" aria-label={`Delete ${card.title}`} onClick={onRemove}><Icon name="bin" /></Press>}
    </motion.article>
  );
}

function Shelf({ tell }: Pick<Shared, 'tell'>) {
  const { still } = useFeel(), [cards, setCards] = useState<Card[] | null>(null), doomed = useRef(new Map<string, number>());
  const load = useCallback(() => api.films().then((r) => setCards(r.films.filter((f) => !doomed.current.has(f.id))), (e: Error) => { setCards([]); tell(e.message); }), [tell]);
  useEffect(() => { void load(); }, [load]);
  const sample: Card = { id: SAMPLE.id, title: SAMPLE.title, topic: SAMPLE.topic, stage: 'ready', createdAt: '', count: SAMPLE.scenes.length, palette: SAMPLE.palette, rigs: [], poster: SHOT };
  // Gone from the shelf at once. Really deleted only after the chance to undo has passed.
  const remove = (c: Card) => {
    setCards((q) => q?.filter((x) => x.id !== c.id) ?? null);
    doomed.current.set(c.id, window.setTimeout(() => { api.remove(c.id).catch((e: Error) => tell(e.message)).finally(() => { doomed.current.delete(c.id); void load(); }); }, 6000));
    tell(`Deleted \u201c${c.title}\u201d.`, () => { clearTimeout(doomed.current.get(c.id)); doomed.current.delete(c.id); void load(); });
  };
  return (
    <section className="shelf" id="films">
      <Cut ink="var(--night)" seed={3} />
      <Reveal className="shelf-in">
        <Rise><h2>On the shelf</h2></Rise>
        <div className="films">
          <AnimatePresence mode="popLayout">
            {cards === null && [0, 1].map((i) => <div key={i} className="film"><Ghost h="auto" r={18} order={i} style={{ aspectRatio: '16 / 9' }} /><Ghost w="70%" h={22} order={i + 1} style={{ margin: '16px 0 8px' }} /><Ghost w="34%" h={14} order={i + 2} /></div>)}
            {cards?.map((c) => <motion.div key={c.id} layout exit={{ y: 160, rotate: 8, opacity: 0, transition: { duration: 0.3 } }}><Rise><FilmCard card={c} onRemove={() => remove(c)} /></Rise></motion.div>)}
            <motion.div key="sample" layout><Rise><FilmCard card={sample} /></Rise></motion.div>
            {cards?.length === 0 && <motion.div key="next" layout><Rise><button type="button" className="next" onClick={() => { scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); document.querySelector<HTMLElement>('.question textarea')?.focus({ preventScroll: true }); }}>Yours goes here</button></Rise></motion.div>}
          </AnimatePresence>
        </div>
      </Reveal>
    </section>
  );
}

/* ---------- the spring ---------- */

const RANGE = { stiffness: [40, 700], damping: [4, 60] } as const;
function Tuner() {
  const { spring, setSpring, still } = useFeel(), pad = useRef<HTMLDivElement>(null), [drop, setDrop] = useState(0), dragging = useRef(false);
  const u = (spring.damping - RANGE.damping[0]) / (RANGE.damping[1] - RANGE.damping[0]), v = (spring.stiffness - RANGE.stiffness[0]) / (RANGE.stiffness[1] - RANGE.stiffness[0]);
  const ratio = spring.damping / (2 * Math.sqrt(spring.stiffness)), mood = ratio < 0.2 ? 'jelly' : ratio < 0.45 ? 'bouncy' : ratio < 0.8 ? 'lively' : ratio < 1.05 ? 'tidy' : 'heavy';
  const path = Array.from({ length: 121 }, (_, i) => `${i ? 'L' : 'M'}${(i / 120) * 400} ${170 - settle((i / 120) * 1.4, spring.stiffness, spring.damping) * 100}`).join('');
  const drag = (e: React.PointerEvent) => {
    const r = pad.current!.getBoundingClientRect(), k = (n: number) => Math.min(1, Math.max(0, n));
    const a = k((e.clientX - r.left) / r.width), b = 1 - k((e.clientY - r.top) / r.height);
    setSpring({ damping: Math.round(RANGE.damping[0] + a * (RANGE.damping[1] - RANGE.damping[0])), stiffness: Math.round(RANGE.stiffness[0] + b * (RANGE.stiffness[1] - RANGE.stiffness[0])) });
  };
  return (
    <section className="tuner">
      <Cut ink="var(--near)" seed={5} />
      <Reveal className="tuner-in">
        <Rise className="tuner-words">
          <h2>Everything here hangs on one spring</h2>
          <p>Buttons, cards, the things you throw around the stage. Drag the dot and the whole site changes how it moves. Right now it is <b>{mood}</b>.</p>
          <label>Stiffness <output>{spring.stiffness}</output><input type="range" min={RANGE.stiffness[0]} max={RANGE.stiffness[1]} value={spring.stiffness} onChange={(e) => setSpring({ ...spring, stiffness: +e.target.value })} onPointerUp={() => setDrop((n) => n + 1)} /></label>
          <label>Damping <output>{spring.damping}</output><input type="range" min={RANGE.damping[0]} max={RANGE.damping[1]} value={spring.damping} onChange={(e) => setSpring({ ...spring, damping: +e.target.value })} onPointerUp={() => setDrop((n) => n + 1)} /></label>
          <Press onClick={() => { setSpring(FACTORY); setDrop((n) => n + 1); }}>Put it back</Press>
        </Rise>
        <Rise className="pad-wrap">
          <div ref={pad} className="pad" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true; drag(e); }} onPointerMove={(e) => { if (dragging.current) drag(e); }} onPointerUp={() => { dragging.current = false; setDrop((n) => n + 1); }}>
            <svg viewBox="0 0 400 240" preserveAspectRatio="none" aria-hidden><path d="M0 70H400" className="goal" /><path d={path} className="curve" /></svg>
            <span className="dot" style={{ left: `${u * 100}%`, top: `${(1 - v) * 100}%` }} />
            <motion.span key={drop} className="ball" initial={still ? false : { y: -190, scaleY: 1.15 }} animate={{ y: 0, scaleY: 1 }} aria-hidden />
          </div>
        </Rise>
      </Reveal>
    </section>
  );
}

export function Home(props: Shared) {
  const k = props.keyState;
  return (
    <div className="home">
      <header className="mast">
        <a className="mark" href="#/">Diorama</a>
        <nav><a href="#films">Films</a><Press onClick={() => props.ask()}>{!k || k.key === 'none' ? 'Add a key' : k.key === 'bad' ? 'Fix the key' : k.left != null ? `$${k.left.toFixed(2)} left` : 'Settings'}</Press></nav>
      </header>
      <main><Hero {...props} /><PullApart /><CrewLine /><Shelf tell={props.tell} /><Tuner /></main>
      <footer><p>Runs on this computer. Only the words, a few still frames and the narration go to OpenRouter.</p></footer>
    </div>
  );
}
