import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { PALETTES } from '../engine/color.ts';
import { lint, stage, toBeats } from '../engine/check.ts';
import type { Film, Role, Scene } from '../engine/types.ts';
import type { Voice } from '../engine/voices.ts';
import { loadCrew } from './config.ts';
import { animate, critique, direct, illustrate, research, revise, write, type Desk } from './crew.ts';
import { ApiError, modelInfo, speak, speechCost } from './openrouter.ts';
import { stills, surface } from './stills.ts';
import { add, folder, load, save, type Record_ } from './store.ts';

/* ---------- telling the browser ---------- */

/** What one agent is doing this second. `tail` is the end of what it is writing. */
export type Job = { id: string; role: Role; label: string; tail: string };
export type Event = { type: 'film'; film: Film } | { type: 'jobs'; jobs: Job[] };

const ears = new Map<string, Set<(e: Event) => void>>();
const jobs = new Map<string, Map<string, Job>>();
const pending = new Map<string, Set<'film' | 'jobs'>>();

function tell(id: string, what: 'film' | 'jobs') {
  if (what === 'film') save(id);
  const waiting = pending.get(id);
  if (waiting) return void waiting.add(what);
  pending.set(id, new Set([what]));
  // Agents write many times a second. The browser needs about ten.
  setTimeout(() => {
    const kinds = pending.get(id); pending.delete(id);
    const rec = load(id);
    if (!rec) return;
    for (const hear of ears.get(id) ?? []) {
      if (kinds?.has('film')) hear({ type: 'film', film: rec.film });
      if (kinds?.has('jobs')) hear({ type: 'jobs', jobs: [...(jobs.get(id)?.values() ?? [])] });
    }
  }, 90);
}
export function listen(id: string, hear: (e: Event) => void): () => void {
  const rec = load(id);
  if (!ears.has(id)) ears.set(id, new Set());
  ears.get(id)!.add(hear);
  if (rec) { hear({ type: 'film', film: rec.film }); hear({ type: 'jobs', jobs: [...(jobs.get(id)?.values() ?? [])] }); }
  return () => { ears.get(id)?.delete(hear); };
}

/** Puts an agent on stage for as long as its work takes. */
async function onStage<T>(rec: Record_, role: Role, label: string, signal: AbortSignal, work: (desk: Desk) => Promise<T>): Promise<T> {
  const film = rec.film, id = randomBytes(4).toString('hex'), job: Job = { id, role, label, tail: '' };
  if (!jobs.has(film.id)) jobs.set(film.id, new Map());
  jobs.get(film.id)!.set(id, job);
  tell(film.id, 'jobs');
  try {
    signal.throwIfAborted();
    return await work({
      signal,
      onText: (t) => { job.tail = t.slice(-90).replace(/\s+/g, ' '); tell(film.id, 'jobs'); },
      onCost: (r, usd) => { film.spend[r] = (film.spend[r] ?? 0) + usd; tell(film.id, 'film'); },
    });
  } finally { jobs.get(film.id)?.delete(id); tell(film.id, 'jobs'); }
}

/* ---------- running ---------- */

const running = new Map<string, AbortController>();
export const isRunning = (id: string) => running.has(id);
export const stop = (id: string) => running.get(id)?.abort(new DOMException('Stopped', 'AbortError'));

/** At most `limit` at once. One failure does not sink the others unless `handle` rethrows. */
async function crowd<T>(items: T[], limit: number, handle: (item: T) => Promise<void>) {
  const queue = [...items], errors: unknown[] = [];
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (queue.length && !errors.length) try { await handle(queue.shift()!); } catch (e) { errors.push(e); }
  }));
  if (errors.length) throw errors[0];
}
const isFatal = (e: unknown, signal: AbortSignal) => signal.aborted || (e instanceof ApiError && [401, 402].includes(e.status));
const wordsOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function create(topic: string, options: Film['options']): Film {
  const film: Film = {
    id: randomBytes(8).toString('hex'), topic, title: topic, createdAt: new Date().toISOString(), stage: 'working',
    palette: PALETTES.picturebook, look: '', facts: [], props: [], rigs: [], scenes: [], options, spend: {},
  };
  add({ film });
  return film;
}

/** Runs whatever is not done yet, so the same call starts a film and carries on after a stop or a failure. */
export async function run(id: string): Promise<void> {
  const rec = load(id);
  if (!rec || running.has(id)) return;
  const film = rec.film, ctl = new AbortController(), { signal } = ctl;
  running.set(id, ctl);
  film.stage = 'working'; delete film.error;
  tell(id, 'film');
  const troubles: string[] = [];
  try {
    if (!film.scenes.length) {
      if (film.options.research && !rec.notes) rec.notes = await onStage(rec, 'researcher', 'reading up', signal, (d) => research(film, d));
      const draft = await onStage(rec, 'writer', 'writing the script', signal, (d) => write(film, rec.notes?.notes ?? '', rec.notes?.citations ?? [], d));
      film.title = draft.title; film.facts = draft.facts;
      film.scenes = draft.scenes.map((s, i): Scene => ({
        id: `s${i + 1}-${randomBytes(2).toString('hex')}`, title: s.title, intent: s.intent, set: 'plain', seed: i + 1,
        beats: toBeats(s.lines), actors: [], camera: [], transition: i ? 'iris' : 'cut', stage: 'waiting',
      }));
      tell(id, 'film');
    }
    if (!rec.directed) {
      const d = await onStage(rec, 'director', 'choosing the look', signal, (desk) => direct(film, desk));
      film.palette = PALETTES[d.palette]; film.look = d.look; film.props = d.props;
      film.scenes.forEach((s, i) => Object.assign(s, d.scenes[i], { note: d.notes[i] }));
      rec.directed = true;
      tell(id, 'film');
    }
    const voice = film.options.narrate ? narrate(rec, signal).catch((e: unknown) => { if (isFatal(e, signal)) { ctl.abort(e); throw e; } troubles.push(`Narration: ${wordsOf(e)}`); }) : Promise.resolve();
    const pictures = (async () => {
      await crowd(film.props.filter((p) => p.status !== 'done'), 3, async (p) => {
        p.status = 'drawing'; tell(id, 'film');
        try {
          const rig = await onStage(rec, 'illustrator', `drawing ${p.name}`, signal, (d) => illustrate(film, p, d));
          film.rigs = [...film.rigs.filter((r) => r.id !== rig.id), rig]; p.status = 'done';
        } catch (e) {
          p.status = signal.aborted ? 'waiting' : 'failed';
          if (isFatal(e, signal)) { ctl.abort(e); throw e; }
          // The animators simply never hear about a prop that did not work out.
        } finally { tell(id, 'film'); }
      });
      await crowd(film.scenes.filter((s) => s.stage !== 'ready'), 3, async (s) => {
        try { await makeScene(rec, s.id, signal); } catch (e) {
          setScene(film, s.id, { stage: signal.aborted ? 'waiting' : 'failed', note: s.note });
          tell(id, 'film');
          if (isFatal(e, signal)) { ctl.abort(e); throw e; }
          troubles.push(`${s.title}: ${wordsOf(e)}`);
        }
      });
    })();
    const [a, b] = await Promise.allSettled([pictures, voice]);
    for (const r of [a, b]) if (r.status === 'rejected') throw r.reason;
    film.stage = troubles.length ? 'failed' : 'ready';
    if (troubles.length) film.error = troubles.slice(0, 2).join(' ');
  } catch (e) {
    const why = signal.aborted ? signal.reason : e;
    const stopped = why instanceof DOMException && why.name === 'AbortError';
    film.stage = stopped ? 'stopped' : 'failed';
    if (!stopped) film.error = wordsOf(why);
    for (const s of film.scenes) if (s.stage !== 'ready' && s.stage !== 'failed') s.stage = 'waiting';
  } finally { running.delete(id); tell(id, 'film'); }
}

const setScene = (film: Film, sceneId: string, patch: Partial<Scene>) => {
  const s = film.scenes.find((x) => x.id === sceneId);
  if (s) Object.assign(s, patch);
};
/** Staging and narration are made side by side, so each only ever writes its own half of a scene. */
const applyStaging = (film: Film, next: Scene, to: Scene['stage']) => setScene(film, next.id, { actors: next.actors, camera: next.camera, stage: to });

async function makeScene(rec: Record_, sceneId: string, signal: AbortSignal) {
  const film = rec.film, now = () => film.scenes.find((s) => s.id === sceneId)!, { g } = surface(8, 8);
  const label = now().title;
  setScene(film, sceneId, { stage: 'animating' }); tell(film.id, 'film');
  let next = await onStage(rec, 'animator', label, signal, (d) => animate(film, now(), d));
  const faults = lint(g, film, { ...now(), actors: next.actors, camera: next.camera });
  applyStaging(film, next, 'reviewing'); tell(film.id, 'film');

  const sees = (await modelInfo(loadCrew().critic))?.vision !== false;
  let fixes = [...faults];
  if (sees) try {
    const frames = await stills(film, now());
    fixes = [...faults, ...(await onStage(rec, 'critic', `watching ${label}`, signal, (d) => critique(film, now(), frames, d)))];
  } catch (e) { if (isFatal(e, signal)) throw e; /* a missing review is no reason to lose the scene */ }
  // Once for everything that was noticed, then once more only if arithmetic still finds a fault.
  for (let round = 0, left = faults.length; fixes.length && round < 2; round++) try {
    setScene(film, sceneId, { stage: 'revising' }); tell(film.id, 'film');
    next = await onStage(rec, 'animator', `fixing ${label}`, signal, (d) => animate(film, now(), d, fixes.slice(0, 8)));
    const still = lint(g, film, { ...now(), actors: next.actors, camera: next.camera });
    // A new version is kept only if it did not break something the last one had right.
    if (still.length > left) break;
    applyStaging(film, next, 'revising');
    fixes = still; left = still.length;
  } catch (e) { if (isFatal(e, signal)) throw e; break; }
  setScene(film, sceneId, { stage: 'ready' }); tell(film.id, 'film');
}

/* ---------- narration ---------- */

export async function audioSeconds(bytes: Buffer): Promise<number> {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  try { return await input.computeDuration(); } finally { input.dispose(); }
}

/** Films from before voices were remembered were all read by the first one. */
const FIRST_VOICE: Voice = { model: 'hexgrad/kokoro-82m', voice: 'bm_george' };

/**
 * One clip per beat, so pictures land on the words. The clip's real length then sets the beat's length.
 * With `anew`, every line is read again in that voice, and the old reading stays until the last new line is in.
 */
async function narrate(rec: Record_, signal: AbortSignal, anew?: Voice) {
  const film = rec.film, crew = loadCrew(), lines = film.scenes.flatMap((s) => s.beats.filter((b) => b.say).map((b) => ({ s: s.id, b: b.id, say: b.say, has: !!b.audio })));
  const voice = anew ?? film.voice ?? (lines.some((l) => l.has) ? FIRST_VOICE : { model: crew.narrator, voice: crew.voice });
  const todo = anew ? lines : lines.filter((l) => !l.has), held: (() => void)[] = [];
  if (!todo.length) return;
  if (!anew) film.voice = voice;
  await onStage(rec, 'narrator', anew ? 'reading it again' : 'reading aloud', signal, async (desk) => {
    let done = 0;
    await crowd(todo, 3, async ({ s, b, say }) => {
      const { audio, kind } = await speak({ ...voice, input: say, signal }), sec = await audioSeconds(audio), name = `${randomBytes(6).toString('hex')}.${kind}`;
      desk.onCost('narrator', await speechCost(voice.model, say, sec));
      await writeFile(join(folder(film.id), 'audio', name), audio);
      const use = () => {
        const beat = film.scenes.find((x) => x.id === s)?.beats.find((x) => x.id === b);
        if (beat?.say === say) { beat.audio = name; beat.sec = Math.max(1, sec + 0.28); }
      };
      if (anew) held.push(use); else use();
      desk.onText?.(`${++done} of ${todo.length} lines`);
      tell(film.id, 'film');
    });
  });
  if (anew) { held.forEach((use) => use()); film.voice = voice; tell(film.id, 'film'); }
}
/** Reads whatever has no recording yet, or everything again in a new voice. */
export async function readAloud(id: string, anew?: Voice) {
  const rec = load(id);
  if (!rec) return;
  if (running.has(id)) throw new Conflict('The crew is busy with this film. Try again in a moment.');
  const ctl = new AbortController();
  running.set(id, ctl);
  try { await narrate(rec, ctl.signal, anew); delete rec.film.error; } finally { running.delete(id); tell(id, 'film'); }
}

/* ---------- edits ---------- */

const busy = (s: Scene) => s.stage !== 'ready' && s.stage !== 'failed' && s.stage !== 'waiting';
export class Conflict extends Error {}

export function editScene(id: string, sceneId: string, patch: Record<string, unknown>): Scene | undefined {
  const rec = load(id), i = rec?.film.scenes.findIndex((s) => s.id === sceneId) ?? -1;
  if (!rec || i < 0) return undefined;
  const old = rec.film.scenes[i];
  if (busy(old)) throw new Conflict('An agent is working on this scene. Try again when it is done.');
  const beats = patch.beats === undefined ? old.beats : toBeats(patch.beats, old.beats);
  const next = stage({ ...old, beats: beats.length ? beats : old.beats }, { actors: patch.actors, camera: patch.camera, title: patch.title, set: patch.set, seed: patch.seed, transition: patch.transition }, rec.film.rigs);
  rec.film.scenes[i] = { ...next, stage: next.actors.length ? 'ready' : old.stage };
  tell(id, 'film');
  if (rec.film.options.narrate && next.beats.some((b) => b.say && !b.audio)) void readAloud(id).catch((e: unknown) => { rec.film.error = `Narration: ${wordsOf(e)}`; });
  return rec.film.scenes[i];
}

export async function askForChange(id: string, sceneId: string, request: string): Promise<{ scene: Scene; reply: string } | undefined> {
  const rec = load(id), scene = rec?.film.scenes.find((s) => s.id === sceneId);
  if (!rec || !scene) return undefined;
  if (busy(scene)) throw new Conflict('An agent is already working on this scene.');
  const was = scene.stage;
  scene.stage = 'revising'; tell(id, 'film');
  try {
    const done = await onStage(rec, 'editor', scene.title, AbortSignal.timeout(300_000), (d) => revise(rec.film, scene, request, d));
    const i = rec.film.scenes.findIndex((s) => s.id === sceneId);
    if (i < 0) return undefined;
    rec.film.scenes[i] = { ...done.scene, stage: 'ready' };
    if (rec.film.options.narrate && done.scene.beats.some((b) => b.say && !b.audio)) void readAloud(id).catch((e: unknown) => { rec.film.error = `Narration: ${wordsOf(e)}`; });
    return { scene: rec.film.scenes[i], reply: done.reply };
  } catch (e) { scene.stage = was; throw e; } finally { tell(id, 'film'); }
}

export async function addScene(id: string, request: string, after: number): Promise<{ scene: Scene; reply: string } | undefined> {
  const rec = load(id);
  if (!rec) return undefined;
  const blank: Scene = { id: `s${randomBytes(4).toString('hex')}`, title: 'New scene', intent: request.slice(0, 600), set: 'plain', seed: 1 + Math.floor(Math.random() * 900), beats: [{ id: 'b1', say: '', sec: 3 }], actors: [], camera: [], transition: 'iris', stage: 'waiting' };
  rec.film.scenes.splice(Math.max(0, Math.min(rec.film.scenes.length, after)), 0, blank);
  tell(id, 'film');
  try { return await askForChange(id, blank.id, `This scene is new and empty. Write two or three lines of narration for it and stage it. It should show: ${request}`); } catch (e) {
    rec.film.scenes = rec.film.scenes.filter((s) => s.id !== blank.id); tell(id, 'film'); throw e;
  }
}

export function editFilm(id: string, patch: { title?: unknown; palette?: unknown; order?: unknown }): Film | undefined {
  const rec = load(id);
  if (!rec) return undefined;
  const { film } = rec;
  if (typeof patch.title === 'string' && patch.title.trim()) film.title = patch.title.trim().slice(0, 80);
  if (typeof patch.palette === 'string' && patch.palette in PALETTES) film.palette = PALETTES[patch.palette];
  if (Array.isArray(patch.order)) {
    const want = patch.order as unknown[], known = film.scenes.filter((s) => want.includes(s.id));
    // A scene the list leaves out is on its way to the bin, so it waits at the end.
    const place = (s: Scene) => (want.includes(s.id) ? want.indexOf(s.id) : Infinity);
    if (known.length && known.length === want.length) film.scenes.sort((a, b) => Math.sign(place(a) - place(b)) || 0);
  }
  tell(id, 'film');
  return film;
}
export function dropScene(id: string, sceneId: string): boolean {
  const rec = load(id), s = rec?.film.scenes.find((x) => x.id === sceneId);
  if (!rec || !s) return false;
  if (busy(s) || running.has(id)) throw new Conflict('Wait for the crew to finish, or press Stop, before removing a scene.');
  rec.film.scenes = rec.film.scenes.filter((x) => x !== s);
  tell(id, 'film');
  return true;
}
