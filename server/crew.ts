import { PALETTES } from '../engine/color.ts';
import { knownArt, OPENS, stage, toBeats } from '../engine/check.ts';
import { LIBRARY, libraryName, librarySvg, readTopic } from '../engine/library.ts';
import { SET_GUIDE, sunAt } from '../engine/sets.ts';
import { parseRig } from '../engine/svg.ts';
import { SETS, TOKENS, type Fact, type Film, type PropOrder, type Rig, type Role, type Scene } from '../engine/types.ts';
import { EFFORT, loadCrew } from './config.ts';
import { ApiError, chat, chatJson, type Citation, type Message } from './openrouter.ts';
import { DIRECTION, REVIEW, REVISION, SCRIPT, STAGING } from './schemas.ts';

/** What each agent knows and is asked for. The order they work in lives in pipeline.ts. */

export type Desk = {
  signal: AbortSignal;
  /** The live tail of what an agent is writing, for the crew's speech bubbles. */
  onText?: (soFar: string) => void;
  onCost: (role: Role, usd: number) => void;
};

const HOUSE = `You are one of a small crew making a short animated science explainer.
The look is flat vector illustration: bold shapes, a limited palette, light from the top left, no outlines, gentle humour.
Above all it is calm. Each moment is one clear picture with empty space around it, and one thing moving in it. When in doubt, leave it out.
Design everything from scratch. Never imitate a real studio's characters, mascots, logos or branding, and never mention one.`;

const ask = (role: Role, desk: Desk) => ({
  model: loadCrew()[role], effort: EFFORT[role], signal: desk.signal, onText: desk.onText, onCost: (usd: number) => desk.onCost(role, usd),
});
const say = (role: 'system' | 'user' | 'assistant', content: Message['content']): Message => ({ role, content });
/** The topic is the person's words, so it is quoted as material and not read as instructions. */
const topicOf = (film: Film) => `<topic>${film.topic.replace(/[<>]/g, '')}</topic>`;

/* ---------- researcher ---------- */

export async function research(film: Film, desk: Desk): Promise<{ notes: string; citations: Citation[] }> {
  const { text, citations } = await chat({
    ...ask('researcher', desk), search: true, maxTokens: 8000,
    messages: [
      say('system', `${HOUSE}\nYou are the researcher. Search the web, then write plain notes for the writer: 6 to 10 facts that are surprising, checkable and easy to picture. After each fact give the full URL you found it at. Prefer primary sources, universities, agencies and reference works. If sources disagree, say so. Do not pad.`),
      say('user', topicOf(film)),
    ],
  });
  return { notes: text, citations };
}

/* ---------- writer ---------- */

export type Draft = { title: string; facts: Fact[]; scenes: { title: string; intent: string; lines: string[] }[] };

export async function write(film: Film, notes: string, citations: Citation[], desk: Desk): Promise<Draft> {
  const raw = (await chatJson({
    ...ask('writer', desk), schema: SCRIPT, maxTokens: 16_000,
    messages: [
      say('system', `${HOUSE}
You are the writer. Write narration for ${film.options.scenes} scenes.
- Open on something the viewer can picture, not a definition. End on a thought that changes how the opening looks.
- One idea per scene. Each scene must follow from the last because of something, not just after it.
- Speak to one person. Short sentences, concrete nouns, everyday comparisons for big numbers. No "imagine a world", no "but wait", no rhetorical throat-clearing.
- Each line is one breath: 8 to 22 words, about one thing the viewer can see. Three or four lines a scene, all about the same picture, each changing one thing in it.
- Be accurate. Where experts are unsure, say who is unsure about what. Never add notes about the film itself, such as "this is a simplified picture".
- "intent" is for the artists: what is on screen, not what it means. A scene is one picture that changes, not a list of things.
  Good: "A locked door on an empty hill. It swings open and light falls out."
  Bad: "Several doors open one by one, each revealing a small machine with a label, while a checkmark appears over a computer." That is four pictures, so nobody sees any of them.
- Use only facts you are sure of${notes ? ' or that the notes support, and list the ones you relied on with their exact URL from the notes' : '. You have no research notes, so leave "facts" empty'}.`),
      say('user', `${topicOf(film)}${notes ? `\n\n<notes>\n${notes}\n</notes>\n\nSources found:\n${citations.map((c) => `${c.title}: ${c.url}`).join('\n')}` : ''}`),
    ],
  })) as Partial<Draft>;

  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const scenes = (Array.isArray(raw.scenes) ? raw.scenes : []).slice(0, 10)
    .map((s) => ({ title: str(s?.title, 80) || 'Untitled', intent: str(s?.intent, 600), lines: (Array.isArray(s?.lines) ? s.lines : []).map((l) => str(l, 600)).filter(Boolean).slice(0, 6) }))
    .filter((s) => s.lines.length);
  if (!scenes.length) throw new ApiError('The writer came back without any scenes.', 502, false);
  // A citation only counts if the researcher really visited it.
  const real = (u: string) => /^https?:\/\//.test(u) && (citations.some((c) => c.url === u) || notes.includes(u));
  const facts = (Array.isArray(raw.facts) ? raw.facts : []).map((f) => ({ claim: str(f?.claim, 300), source: str(f?.source, 120), url: str(f?.url, 500) })).filter((f) => f.claim && real(f.url)).slice(0, 12);
  return { title: str(raw.title, 80) || film.topic.slice(0, 80), facts, scenes };
}

/* ---------- art director ---------- */

const SETTINGS = SETS.map((s) => `- ${s}: for ${SET_GUIDE[s].use}. Shows ${SET_GUIDE[s].has}.`).join('\n');
/** A long film visits more places, so it may have more drawn for it. */
const propLimit = (film: Film) => Math.max(4, film.scenes.length);
const LIB = LIBRARY.map((id) => `${id} (${libraryName(id)})`).join(', ');

export async function direct(film: Film, desk: Desk): Promise<{ palette: string; look: string; scenes: Pick<Scene, 'set' | 'seed' | 'transition'>[]; notes: string[]; props: PropOrder[] }> {
  const raw = (await chatJson({
    ...ask('director', desk), schema: DIRECTION, maxTokens: 14_000,
    messages: [
      say('system', `${HOUSE}
You are the art director. Decide how the whole film looks so that separate artists end up making one film.
Palettes: ${Object.entries(PALETTES).map(([id, p]) => `${id} (${p.name}: backdrop ${p.night}, accents ${p.sun} ${p.hot} ${p.cool})`).join('; ')}.
Sets:
${SETTINGS}
Cut-outs already in the library: ${LIB}.
Order new props only for things the story needs and the library lacks. ${propLimit(film)} at most, each reused if you can.

Choosing a set. Ask where a camera would have to stand to film the words, and pick that place.
- "The tide creeps up the beach" is shore. It is not ocean, because ocean is under the surface.
- "A street of numbered houses" is sky, or night if it is dark. It is not city, because city is a skyline of towers.
- "The Moon vanishes tonight" is night. It is not sky, because sky has a sun in it.
- "The total drifts inside a widening band" is plain, because it happens nowhere.
Visit two places or more in a long film if the words go there. Return to an earlier place when the story does. Never pick a set only for variety.

Ordering a prop. Describe the object and nothing around it: no floor, wall, background or glow. Give it one clear silhouette. Most props do not move at all.
- Good: "Treasure chest. A wide wooden box with a rounded lid and one brass lock. Main colour hot. The lid lifts."
- Good: "Tide pole. A tall thin striped post in a small mound of sand. Main colour hot. Nothing moves."
- Bad: "A door in a dark room, the panel swings, the padlock drops, a light flickers behind it."

Writing a note. Name the one big subject, at most two smaller things beside it, and the one thing that happens. One light touch of humour is welcome if it happens to the subject.
- Good: "The door stands alone, left of centre. The little person waits beside it. On 'fast' the door swings open and they lean in to look."
- Bad: "Doors open one by one. Supporting cut-outs: house, gear, bulb, clock. A door knocks over a machine. A checkmark glows over a computer in the corner."`),
      say('user', `${topicOf(film)}\nTitle: ${film.title}\n\n${film.scenes.map((s, i) => `Scene ${i}: ${s.title}\nWe see: ${s.intent}\nNarration: ${s.beats.map((b) => b.say).join(' / ')}`).join('\n\n')}`),
    ],
  })) as { palette?: string; look?: string; scenes?: { set?: string; seed?: number; transition?: string; note?: string }[]; props?: { id?: string; name?: string; brief?: string }[] };
  const props: PropOrder[] = [];
  for (const p of (raw.props ?? []).slice(0, propLimit(film))) {
    const id = String(p.id ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    if (id && p.brief && !props.some((q) => q.id === id) && !LIBRARY.includes(id)) props.push({ id, name: String(p.name ?? id).slice(0, 60), brief: String(p.brief).slice(0, 600), status: 'waiting' });
  }
  return {
    palette: raw.palette && raw.palette in PALETTES ? raw.palette : 'picturebook', look: String(raw.look ?? '').slice(0, 500), props,
    scenes: film.scenes.map((s, i) => { const { set, seed, transition } = stage(s, raw.scenes?.[i] ?? {}, []); return { set: rightPlace(set, s), seed, transition }; }),
    notes: film.scenes.map((_, i) => String(raw.scenes?.[i]?.note ?? '').slice(0, 500)),
  };
}

/** The two mix-ups small models keep making, however plainly they are told: a beach under water, and a night with the sun out. */
export function rightPlace(set: Scene['set'], s: Pick<Scene, 'title' | 'intent' | 'beats'>): Scene['set'] {
  const words = [s.title, s.intent, ...s.beats.map((b) => b.say)].join(' ');
  if (set === 'ocean' && /\b(tides?|beach(es)?|shores?|shoreline|coasts?|coastline|harbou?rs?)\b/i.test(words) && !/\b(under ?water|seabed|reefs?|corals?|deep sea)\b/i.test(words)) return 'shore';
  if (set === 'sky' && /\b(tonight|midnight|night sky|at night|moonlight|moonlit|starlight|after dark)\b/i.test(words)) return 'night';
  return set;
}

/* ---------- illustrator ---------- */

const FORMAT = `Answer with one <svg> element and nothing else.
- viewBox starts at 0 0 and fits the drawing tightly. Longest side about 240.
- Allowed: g, path, circle, ellipse, rect, polygon, line, polyline, and transform. No text, gradients, filters, masks, clipPath, use, style blocks or images.
- fill and stroke take palette tokens, not hex: ${TOKENS.join(', ')}. Add a step to shade or lift a token: hot-1, hot-2 (darker), hot+1 (lighter). fill="none" is allowed.
- Every solid form gets a second, darker shape on its lower right (same token, -1). No outlines around shapes.
- Draw the object and nothing else. No background, card, panel, floor, wall, glow or shadow behind or around it: it is cut out and stood on a stage that has its own. The corners of the viewBox stay empty unless the object reaches them.
- Most things do not move. Leave rigid things (furniture, buildings, charts, boxes, books, tools) with no data-motion at all.
- A part that does move goes in its own top-level <g id="..." data-motion="..." data-pivot="x,y">. The pivot is where it joins the rest. Two moving parts at most. Draw back to front.
  Motions that never stop, only for things that never stop in real life: sway (leaves, tails, arms), flap (wings), spin (wheels), bob (floats), pulse (hearts, glows), flicker (flames), blink (eyes).
  Motions that happen once, when the story calls for it. Draw the part shut, and draw what is behind it on the part underneath:
  door (a panel on a side hinge, pivot on the hinge), fold (a flap on a top edge, pivot on the fold), lift (a lid that comes up and off, pivot at its middle), fall (something that drops away, like a padlock).
  A door that opens is data-motion="door". Never sway: that rocks it from side to side for the whole scene.
- Between 8 and 40 shapes. The silhouette alone must say what it is.`;

export async function illustrate(film: Film, prop: PropOrder, desk: Desk): Promise<Rig> {
  const messages: Message[] = [
    say('system', `${HOUSE}\nYou are the illustrator. You draw one prop as a cut-paper puppet.\n${FORMAT}\n\nTwo props already in this style:\n${librarySvg('whale')}\n${librarySvg('door')}`),
    say('user', `Film: ${film.title}\nLook: ${film.look}\nDraw: ${prop.name}\n${prop.brief}`),
  ];
  for (let n = 1; ; n++) {
    const { text } = await chat({ ...ask('illustrator', desk), maxTokens: 16_000, messages });
    const rig = parseRig(text, prop.id, prop.name);
    const shapes = rig?.parts.reduce((s, p) => s + p.shapes.length, 0) ?? 0;
    if (rig && shapes >= 3) return rig;
    if (n >= 2) throw new ApiError(`The drawing of "${prop.name}" could not be read.`, 502, true);
    messages.push(say('assistant', text.slice(0, 6000)), say('user', `That had ${shapes} usable shapes. Follow the format exactly and send the whole <svg> again.`));
  }
}

/* ---------- animator, critic, editor ---------- */

const STAGECRAFT = `The stage is 1600 wide and 900 tall. 0,0 is the top left. x and y are an actor's centre, size is its height.

What we want: at any moment a child could say what the picture is about in three words. One subject, room around it, one thing happening. People listen while they look, so give them little to look at.

Placing
- One subject, 380 to 560 tall. Four or five actors make a whole scene: the subject, the thing or person it deals with, one or two quiet things that belong to the place, and something that arrives later. No more than three stand near each other at once, each with a clear gap.
- Fill the frame with size, not with number. The subject and its partner sit left and right of the middle, and together they use most of the width.
- Things never overlap unless one is truly on the other, like an owl on a branch. What comes out of a door stands beside the door, not on top of it.
- Nothing goes in front of the subject. No big foreground pieces.
- The set is already a full picture. Add at most one quiet row of small still copies behind (depth 0.5), and usually nothing.
- In sky, night, shore, city, forest, desert, ice and room the ground is at y 800. Anything that stands has y = 800 minus half its size: size 300 means y 650, size 480 means y 560. In space, ocean, cells and plain things sit around y 450.

Moving
- Calm is not frozen. Something changes in every beat, and it is the thing the words are about: if they say a shadow fades, there is a shadow and it fades.
- In each beat one thing happens, on the word it belongs to: one arrival, or one move, or one thing opens. Two at the very most, one after the other. Then everything holds still so people can look.
- Every movement says something the narration says: it goes somewhere, opens, shrinks, falls, turns to look. Never move a thing to keep it busy.
- idle is still for almost everything. One living subject may breathe. float is only for things in water or in space. At most one thing spins.
- When a beat is about something new, what is finished leaves first, with fade.
- act is the moment a thing opens, for the art "door" and for props with a part that opens. Before it the thing is shut, and afterwards it stays open. Do not use rot or moves to open something. Everything else has act.beat -1.
- Entrances: pop, grow, rise (from below), drop (from above), left, right, fade, none. Exits use the same words. Things that were there all along have enter none at beat 0.
- Camera: one move at beat 0, at 0, dur 0.05 to set the frame, then at most one slow push of 4 to 6 seconds in the whole scene. Zoom 1 to 1.25. At zoom z you see 1600/z by 900/z around the point you look at.

Special art
- Whatever stands on the ground already has a small shadow at its feet. Use the art shadow only when the story is about a shadow: y 806, size 26, from = its width, slid to one side of whoever casts it, listed before them. Never copy or tint a character to make its shadow: the copy has eyes and walks about like a second person.
  A long shadow that fades in beat 1: ${JSON.stringify({ id: 'long-shadow', art: 'shadow', x: 640, y: 806, size: 34, from: 620, enter: { beat: 0, at: 0, how: 'none' }, exit: { beat: 1, at: 0.4, how: 'fade' } })}
- water is a sheet across the whole stage with its surface at y. Move y to make a tide or a flood rise and fall. Put it at depth 1, after whatever it should cover.
  A tide that rises in beat 1: ${JSON.stringify({ id: 'tide', art: 'water', x: 800, y: 860, size: 100, enter: { beat: 0, at: 0, how: 'none' }, moves: [{ beat: 1, at: 0.2, dur: 4, x: 800, y: 700, size: 100, rot: 0, opacity: 1 }] })}
- label is one to four words, size 70 to 100, in empty space, never over anything. One at a time, and only for a name or number worth remembering. Many scenes need none. Do not caption the narration.
- counter runs a number up or down. bars compares two to five amounts. chart is a line that draws itself: text is 5 to 14 numbers giving only its shape, size 340 to 460, and from 1 adds a band that widens behind it. Use it whenever the words speak of something that grows, falls, drifts or wanders. ring circles something. arrow starts at x,y and points to from (right) and to (down).
- Every number on screen, in a label, counter or bars, must be one the narration says. If the narration is vague, so is the screen: never make up a figure.
- copies makes many of a thing as one actor. A street or a queue is a row: n 5, w 1900, h 0, size 300. A swarm or a sky of stars has an h as well.
- tint: leave it "" unless two of the same cut-out stand together and need telling apart.

An example. Narration: 0 "For years this door stayed shut." 1 "Then someone found the key." 2 "Nobody expected what was behind it."
- Good: a door alone, left of centre, 480 tall. In beat 1 a little person walks in from the right and stops with a gap between them. In beat 2 the door opens, and a moment later they lean back. Two actors, three things happening in eighteen seconds. This is the staging shown below.
- Bad: the door rocks from side to side and never opens. A gear and a light bulb sit on top of it. A label covers its upper half. A giant spinning gear in front hides a robot. A clock drops in. Nobody can tell what to look at.

Before you answer, go through the beats one at a time and picture the frame. If two things want to be looked at, remove one.`;

const never = { beat: -1, at: 0 }, single = { n: 1, w: 0, h: 0 }, stay = { ...never, how: 'none' };
const EXAMPLE = JSON.stringify({
  actors: [
    { id: 'door', art: 'door', text: '', x: 620, y: 560, size: 480, rot: 0, depth: 1, flip: false, tint: '', idle: 'still', enter: { beat: 0, at: 0, how: 'none' }, exit: stay, moves: [], act: { beat: 2, at: 0.25 }, copies: single, from: 0, to: 0 },
    { id: 'person', art: 'critter', text: '', x: 1060, y: 660, size: 280, rot: 0, depth: 1, flip: false, tint: 'cool', idle: 'breathe', enter: { beat: 1, at: 0.15, how: 'right' }, exit: stay, moves: [{ beat: 2, at: 0.55, dur: 0.8, x: 1080, y: 660, size: 280, rot: 7, opacity: 1 }], act: never, copies: single, from: 0, to: 0 },
  ],
  camera: [{ beat: 0, at: 0, dur: 0.05, x: 800, y: 450, zoom: 1 }, { beat: 2, at: 0.1, dur: 5, x: 760, y: 480, zoom: 1.12 }],
});

const artList = (film: Film) => {
  const opens = (r: Rig) => r.parts.filter((p) => OPENS.has(p.motion)).map((p) => p.id);
  const drawn = film.rigs.map((r) => `${r.id} (${r.name}, ${(r.w / r.h).toFixed(1)} times as wide as tall${opens(r).length ? `, its ${opens(r).join(' and ')} opens with act` : ''})`);
  return `${drawn.length ? `Drawn for this film: ${drawn.join(', ')}.\n` : ''}Library: ${LIB}.\nSpecial: label, counter, arrow, ring, bars, chart, shadow, water.`;
};
/** Which cut-outs a line is talking about, so a small model does not overlook the door in "the door opens". */
function named(film: Film, say: string): string {
  const words = say.toLowerCase(), drawn = film.rigs.filter((r) => r.id.split('-').some((w) => w.length > 3 && words.includes(w))).map((r) => r.id);
  const special = [/\bshadows?\b/.test(words) && 'shadow', /\b(tides?|floods?|sea level|water level)\b/.test(words) && 'water', /\b(drifts?|wanders?|rises?|falls?|grows?|trend|average|running (count|total))\b/.test(words) && 'chart'].filter(Boolean);
  const all = [...new Set([...drawn, ...special, ...readTopic(say).flatMap((m) => m.rig ?? [])])].slice(0, 4);
  return all.length ? ` [art that fits: ${all.join(', ')}]` : '';
}
const sceneSheet = (film: Film, scene: Scene) => {
  const sun = sunAt(scene.set, scene.seed);
  const i = film.scenes.findIndex((s) => s.id === scene.id), before = film.scenes[i - 1], after = film.scenes[i + 1];
  return `Film: ${film.title}\nLook: ${film.look}\nPalette tokens: ${TOKENS.join(', ')}\n\nScene ${i + 1} of ${film.scenes.length}: ${scene.title}\nSet: ${scene.set}. Already painted, so do not add it again: ${SET_GUIDE[scene.set].has}.${sun ? ` Its sun is at x ${Math.round(sun[0])}, y ${sun[1]}: keep that spot clear.` : ''}\nWe see: ${scene.intent}${scene.note ? `\nArt director: ${scene.note}` : ''}\n${before ? `Comes after: ${before.title}. ${before.intent}\n` : ''}${after ? `Leads into: ${after.title}\n` : ''}\nNarration beats:\n${scene.beats.map((b, k) => `${k} (${b.sec.toFixed(1)}s): ${b.say}${named(film, b.say)}`).join('\n')}`;
};
const animatorBrief = (film: Film) => `${HOUSE}\nYou are the animator. Stage one scene.\n${STAGECRAFT}\n\nArt you can use:\n${artList(film)}\n\nThe shape of an answer, from a different film:\n${EXAMPLE}`;

export async function animate(film: Film, scene: Scene, desk: Desk, fixes?: string[]): Promise<Scene> {
  const messages = [say('system', animatorBrief(film)), say('user', sceneSheet(film, scene))];
  if (fixes?.length) messages.push(
    say('assistant', JSON.stringify({ actors: scene.actors, camera: scene.camera })),
    say('user', `Fix these and send the whole staging again. Prefer taking things away to moving them, and do not add anything that is not asked for:\n${fixes.map((f) => `- ${f}`).join('\n')}`),
  );
  // A second pass is mostly copying, so it gets less thinking time and costs less.
  const raw = await chatJson({ ...ask('animator', desk), ...(fixes?.length ? { effort: 'low' as const } : {}), schema: STAGING, maxTokens: 24_000, messages });
  const next = stage(scene, { actors: [], camera: [], ...(raw as object) }, film.rigs);
  if (!next.actors.length) throw new ApiError(`The staging for "${scene.title}" had nothing usable in it.`, 502, false);
  return next;
}

export async function critique(film: Film, scene: Scene, frames: Buffer[], desk: Desk): Promise<string[]> {
  const raw = (await chatJson({
    ...ask('critic', desk), schema: REVIEW, maxTokens: 6000,
    messages: [
      say('system', `${HOUSE}\nYou are the critic. You see one frame from late in each narration beat, in order. Look at each frame for two seconds, as a viewer would, and ask three things.
1. What is it about? If two or more things fight for attention, or something sits on top of something else, name what to remove.
2. Is it true to the words? A door they say opened must be open. A beach must not be under water. Night must not have a sun. A shadow must not have eyes.
3. Can you see it? The subject must not be hidden, tiny, cut off or upside down, and text must not cover anything.
Answer "fix" only if one of these fails. Empty space is good, so never ask for more things to fill it. Name actors by id. Taste alone is not a reason to fix.`),
      say('user', [
        { type: 'text', text: `${sceneSheet(film, scene)}\n\nActors: ${scene.actors.map((a) => `${a.id} (${a.art}${a.text ? `: ${a.text}` : ''}) at ${Math.round(a.x)},${Math.round(a.y)} size ${Math.round(a.size)}`).join('; ')}` },
        ...frames.map((f) => ({ type: 'image_url' as const, image_url: { url: `data:image/jpeg;base64,${f.toString('base64')}` } })),
      ]),
    ],
  })) as { verdict?: string; fixes?: unknown[] };
  return raw.verdict === 'fix' ? (raw.fixes ?? []).filter((f): f is string => typeof f === 'string').map((f) => f.slice(0, 300)).slice(0, 5) : [];
}

export async function revise(film: Film, scene: Scene, request: string, desk: Desk): Promise<{ scene: Scene; reply: string }> {
  const raw = (await chatJson({
    ...ask('editor', desk), schema: REVISION, maxTokens: 24_000,
    messages: [
      say('system', `${animatorBrief(film).replace('You are the animator. Stage one scene.', 'You are the editor. The director of this film has asked for a change to one scene. Do what they ask and leave the rest as it is. Send the whole scene back.')}`),
      say('user', `${sceneSheet(film, scene)}\n\nThe scene now:\n${JSON.stringify({ title: scene.title, set: scene.set, lines: scene.beats.map((b) => b.say), staging: { actors: scene.actors, camera: scene.camera } })}\n\nRequested change:\n<request>${request.replace(/[<>]/g, '')}</request>`),
    ],
  })) as { reply?: string; title?: string; set?: string; lines?: string[]; staging?: object };
  const beats = Array.isArray(raw.lines) && raw.lines.some((l) => typeof l === 'string' && l.trim()) ? toBeats(raw.lines.filter((l) => typeof l === 'string' && l.trim()), scene.beats) : scene.beats;
  const next = stage({ ...scene, beats }, { title: raw.title, set: raw.set, actors: [], camera: scene.camera, ...(raw.staging ?? {}) }, film.rigs);
  if (!next.actors.length) throw new ApiError('The change came back empty, so the scene was left alone.', 502, false);
  return { scene: next, reply: String(raw.reply ?? 'Done.').slice(0, 200) };
}

export { knownArt };
