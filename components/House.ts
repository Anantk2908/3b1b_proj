import { mix, paint, PALETTES } from '../engine/color.ts';
import { FONT, drawRig, drawScene, findRig, posterTime } from '../engine/draw.ts';
import type { Ctx } from '../engine/sets.ts';
import { clamp, glide, hash, lerp, rng, sceneLength, spring } from '../engine/time.ts';
import { ROLES, TOKENS, type Film, type Palette, type Role, type Scene, type SetKind } from '../engine/types.ts';
import type { Job } from '../services/api.ts';

/**
 * The studio is a house with its front taken off, one room to each job. Nothing in it is for show:
 * a light is on because that agent is working, the words on the paper are the words being written,
 * and a cut-out lands on the wall when its drawing really arrives.
 */

export type Room = 'attic' | 'library' | 'desk' | 'loft' | 'cutting' | 'floor' | 'booth';
export type Spot = Room | 'house';
export const ROOM_OF: Record<Role, Room> = { researcher: 'library', writer: 'desk', director: 'loft', illustrator: 'cutting', animator: 'floor', critic: 'floor', narrator: 'booth', editor: 'attic' };
const AT: Record<Room, [number, number]> = { attic: [1100, 60], library: [100, 630], desk: [1100, 630], loft: [2100, 630], cutting: [100, 1200], floor: [1100, 1200], booth: [2100, 1200] };
const ROOMS = Object.keys(AT) as Room[];
const SIGN: Record<Room, string> = { attic: 'Editor', library: 'Researcher', desk: 'Writer', loft: 'Art director', cutting: 'Illustrator', floor: 'Animator and critic', booth: 'Narrator' };
const RW = 1000, RH = 550, GY = 500, TAU = Math.PI * 2;
const aim = (s: Spot) => (s === 'house' ? { x: 1600, y: 900, z: 0.5 } : { x: AT[s][0] + RW / 2, y: AT[s][1] + RH / 2, z: 1.6 });

type Station = { on: number; energy: number; phase: number; wait: boolean; n: number };
type Fx = { kind: 'scrap' | 'plus' | 'coin' | 'page'; x: number; y: number; vx: number; vy: number; born: number; life: number; tint: string; spin: number; text?: string; to?: [number, number] };
type Card = { text: string; born: number };

export type Shop = {
  t: number; film: Film | null; jobs: Job[]; still: boolean;
  st: Record<Role, Station>;
  pal: Palette; from: Palette; dyeAt: number;
  tails: Map<string, string>; raw: Partial<Record<Role, string>>;
  wrap: string[]; shown: number; debt: number; cards: (Card | null)[]; cardN: number;
  props: Map<string, { status: string; at: number; board: number }>; boards: (string | null)[];
  scenes: Map<string, { stage: string; at: number; bay: number }>; bays: (string | null)[]; open: number[];
  read: [number, number]; owed: Partial<Record<Role, number>>; paid: Partial<Record<Role, number>>;
  fx: Fx[]; thumbs: Map<string, HTMLCanvasElement>; budget: number;
  cam: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  focus: Spot; focusAt: number; last: Room; cut: Room | null; cutUntil: number; flyUntil: number; wrapAt: number | null;
};

export function openShop(): Shop {
  const st = {} as Record<Role, Station>;
  for (const r of ROLES) st[r] = { on: 0, energy: 0, phase: hash(r) % 7, wait: false, n: 0 };
  return {
    t: 0, film: null, jobs: [], still: false, st, pal: PALETTES.picturebook, from: PALETTES.picturebook, dyeAt: -9,
    tails: new Map(), raw: {}, wrap: [], shown: 0, debt: 0, cards: [null, null, null, null, null, null], cardN: 0,
    props: new Map(), boards: [null, null, null], scenes: new Map(), bays: [null, null, null], open: [0, 0, 0],
    read: [0, 0], owed: {}, paid: {}, fx: [], thumbs: new Map(), budget: 1,
    cam: { ...aim('house'), vx: 0, vy: 0, vz: 0 }, focus: 'house', focusAt: 0, last: 'desk', cut: null, cutUntil: 0, flyUntil: 0, wrapAt: null,
  };
}

/* ---------- reading what the crew is up to ---------- */

/** What an agent has written since the last look. Each look only shows the end of it. */
function fresh(was: string, now: string): string {
  for (let k = Math.min(was.length, now.length); k > 0; k--) if (was.endsWith(now.slice(0, k))) return now.slice(k);
  return now;
}
/** Agents write in JSON. On paper it should read as words. */
export const plain = (s: string) => s.replace(/\\n/g, ' ').replace(/\\"/g, '\u2019').replace(/https?:\S+/g, '').replace(/"\s*:\s*"?/g, ': ').replace(/"\s*,\s*"/g, '. ').replace(/[{}[\]"\\`#*_<>|]/g, ' ').replace(/\s+/g, ' ').trimStart();
const cents = (usd: number) => (usd < 0.01 ? 'under 1\u00a2' : usd < 1 ? `${Math.round(usd * 100)}\u00a2` : `$${usd.toFixed(2)}`);
const ACTIVE = ['animating', 'reviewing', 'revising'];
const BOARD = (b: number): [number, number] => [130 + b * 300, 372];
const BAY = (b: number) => 200 + b * 310;
/** Where each of the crew stands, for whatever rises from them. */
const STAND: Record<Role, [number, number]> = { researcher: [730, 250], writer: [540, 250], director: [668, 250], illustrator: [500, 300], animator: [120, 290], critic: [900, 290], narrator: [250, 240], editor: [560, 250] };
const CELL = (i: number, n: number): [number, number, number, number] => { const cw = Math.min(128, (640 - 8 * (n - 1)) / n), ch = (cw * 9) / 16; return [364 - (n * cw + (n - 1) * 8) / 2 + i * (cw + 8), 70 - ch / 2, cw, ch]; };
const HOOK = (i: number, n: number): [number, number, number, number] => { const rows = n > 5 ? 2 : 1, cols = Math.ceil(n / rows) || 1, cw = 900 / cols, ch = 206 / rows; return [50 + cw * ((i % cols) + 0.5), 46 + ch * (Math.floor(i / cols) + 0.5), cw, ch]; };
const world = (room: Room, x: number, y: number): [number, number] => [AT[room][0] + x, AT[room][1] + y];

function burst(s: Shop, room: Room, x: number, y: number, n: number, tints: string[], kind: Fx['kind'] = 'scrap', power = 1) {
  if (s.still) return;
  const [wx, wy] = world(room, x, y);
  for (let i = 0; i < n; i++) s.fx.push({ kind, x: wx, y: wy, vx: (Math.random() - 0.5) * 520 * power, vy: (-180 - Math.random() * 420) * power, born: s.t, life: 0.7 + Math.random() * 0.6, tint: tints[i % tints.length], spin: (Math.random() - 0.5) * 14 });
  if (s.fx.length > 220) s.fx.splice(0, s.fx.length - 220);
}
/** Something carried from one room to another: notes, pages, orders. */
function send(s: Shop, from: [number, number], to: [number, number], tint: string, delay = 0) {
  if (s.still) return;
  s.fx.push({ kind: 'page', x: from[0], y: from[1], vx: 0, vy: 0, born: s.t + delay, life: 1.15, tint, spin: (Math.random() - 0.5) * 8, to });
  s.flyUntil = Math.max(s.flyUntil, s.t + delay + 1.25);
}
const look = (s: Shop, room: Room, secs: number) => { s.cut = room; s.cutUntil = s.t + secs; };

/** Compares this snapshot with the last one. What changed becomes something that happens in the house. */
export function feed(s: Shop, film: Film, jobs: Job[], wrap: boolean, still: boolean) {
  s.still = still;
  if (!wrap) s.wrapAt = null;
  if (wrap && s.wrapAt === null) {
    s.wrapAt = s.t;
    for (const [x, d] of [[700, 0], [1600, 0.15], [2500, 0.3]]) { burst(s, 'attic', x - 1100, 150, 26, ['sun', 'hot', 'cool', 'leaf', 'paper'], 'scrap', 1.9); s.fx.slice(-26).forEach((f) => { f.born += d; f.life += 1.2; }); }
  }
  if (s.film === film && s.jobs === jobs) return;
  const old = s.film, quiet = !old || still, t = s.t, at = quiet ? -99 : t;

  if (!old || TOKENS.some((k) => old.palette[k] !== film.palette[k])) {
    s.from = quiet ? film.palette : s.pal; s.dyeAt = at;
    if (!quiet) { burst(s, 'loft', 350, 225, 34, ['sun', 'hot', 'cool', 'leaf', 'far'], 'scrap', 1.5); look(s, 'loft', 2.2); }
  }

  for (const r of ROLES) {
    const st = s.st[r], mine = jobs.filter((j) => j.role === r);
    if (!mine.length && st.n && !quiet) {
      // Handing the work on.
      if (r === 'researcher') send(s, world('library', 850, 370), world('desk', 790, 280), 'paper');
      if (r === 'director') { film.props.forEach((_, i) => send(s, world('loft', 350, 225), world('cutting', HOOK(i, film.props.length)[0], HOOK(i, film.props.length)[1]), ['sun', 'hot', 'cool', 'leaf'][i % 4], i * 0.07)); send(s, world('loft', 350, 225), world('floor', 364, 70), 'far', 0.2); }
    }
    st.n = mine.length; st.wait = mine.length > 0 && mine.every((j) => j.tail === 'waiting for a turn');
    if (!mine.length) delete s.raw[r];
  }
  for (const j of jobs) {
    const was = s.tails.get(j.id), st = s.st[j.role];
    if (was === j.tail) continue;
    s.tails.set(j.id, j.tail);
    if (j.tail === 'waiting for a turn' || (was === undefined && !j.tail)) continue;
    const more = fresh(was ?? '', j.tail);
    st.energy = Math.min(1.6, st.energy + 0.5);
    if (j.role === 'narrator') continue;
    // Kept in long stretches, so the lines already on the paper do not shuffle about with every word.
    let raw = (s.raw[j.role] ?? '') + more;
    if (raw.length > 1400) { raw = raw.slice(-700); raw = raw.slice(raw.indexOf(' ') + 1); if (j.role === 'writer') s.shown = Infinity; }
    s.raw[j.role] = raw;
    if (j.role === 'researcher' && (s.debt += more.length) > 55) {
      const late = plain(s.raw.researcher ?? '').match(/[A-Za-z][A-Za-z'\u2019-]{3,}/g)?.slice(-9, -1) ?? [], long = [...late].sort((a, b) => b.length - a.length).slice(0, 2), found = late.filter((w) => long.includes(w)).slice(0, 2).join(' ');
      if (found) { s.debt = 0; s.cards[s.cardN++ % s.cards.length] = { text: found.slice(0, 20), born: at }; }
    }
    if (still) continue;
    if (j.role === 'illustrator') { const b = s.boards.indexOf(j.id); if (b >= 0) burst(s, 'cutting', BOARD(b)[0], BOARD(b)[1], 2, ['paper', 'paper-1']); }
    if (j.role === 'animator') { const sc = film.scenes.find((x) => j.label.endsWith(x.title)), b = sc ? s.bays.indexOf(sc.id) : -1; if (b >= 0) burst(s, 'floor', BAY(b) + (Math.random() - 0.5) * 180, 250 + (Math.random() - 0.5) * 90, 1, ['sun', 'paper'], 'plus', 0); }
    if (j.role === 'editor') burst(s, 'attic', 590, 392, 1, ['ink'], 'scrap', 0.6);
  }
  for (const id of s.tails.keys()) if (!jobs.some((j) => j.id === id)) s.tails.delete(id);
  const typed = plain(s.raw.writer ?? '');
  s.wrap = typed ? wrapText(typed, 21) : [];

  // Three drawing boards, one for each cut-out being made.
  s.boards = s.boards.map((id) => (id && jobs.some((j) => j.id === id) ? id : null));
  for (const j of jobs) if (j.role === 'illustrator' && !s.boards.includes(j.id) && s.boards.includes(null)) s.boards[s.boards.indexOf(null)] = j.id;
  for (const p of film.props) {
    const rec = s.props.get(p.id), job = jobs.find((j) => j.role === 'illustrator' && j.label === `drawing ${p.name}`), board = job ? s.boards.indexOf(job.id) : rec?.board ?? -1;
    if (!rec) { s.props.set(p.id, { status: p.status, at, board }); continue; }
    if (rec.status !== p.status) {
      rec.at = at;
      if (!quiet && p.status === 'done') { look(s, 'cutting', 2.4); if (rec.board >= 0) burst(s, 'cutting', BOARD(rec.board)[0], BOARD(rec.board)[1], 12, ['paper', 'sun', 'leaf']); }
      rec.status = p.status;
    }
    if (job) rec.board = board;
  }

  // Three little theatres, one for each scene being staged.
  const making = film.stage === 'working';
  if (!quiet && old && !old.scenes.length && film.scenes.length) film.scenes.forEach((_, i) => { const [x, y, w, h] = CELL(i, film.scenes.length); send(s, world('desk', 790, 220), world('floor', x + w / 2, y + h / 2), 'paper', i * 0.09); });
  for (const sc of film.scenes) {
    let rec = s.scenes.get(sc.id);
    if (!rec) s.scenes.set(sc.id, (rec = { stage: sc.stage, at, bay: -1 }));
    if (rec.stage !== sc.stage) {
      if (!quiet && making && rec.bay >= 0 && (sc.stage === 'ready' || sc.stage === 'revising' || sc.stage === 'failed')) { look(s, 'floor', 2.6); if (sc.stage === 'ready') burst(s, 'floor', BAY(rec.bay), 250, 14, ['sun', 'leaf', 'paper']); }
      rec.stage = sc.stage; rec.at = at;
    }
    if (making && ACTIVE.includes(sc.stage) && rec.bay < 0 && s.bays.includes(null)) { rec.bay = s.bays.indexOf(null); s.bays[rec.bay] = sc.id; }
  }
  for (const [id, rec] of s.scenes) if (!film.scenes.some((x) => x.id === id)) { if (rec.bay >= 0) s.bays[rec.bay] = null; s.scenes.delete(id); }

  const said = film.scenes.flatMap((x) => x.beats).filter((b) => b.say), count = /(\d+) of (\d+) lines/.exec(jobs.find((j) => j.role === 'narrator')?.tail ?? '');
  s.read = count ? [Number(count[1]), Number(count[2])] : [said.filter((b) => b.audio).length, said.length];

  for (const r of ROLES) {
    const now = film.spend[r] ?? 0, was = s.paid[r];
    if (was !== undefined && now > was + 1e-9 && !quiet) s.owed[r] = (s.owed[r] ?? 0) + now - was;
    s.paid[r] = now;
  }
  s.film = film; s.jobs = jobs;
}

function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (line && line.length + 1 + w.length > width) { out.push(line); line = ''; }
    line = line ? `${line} ${w}` : w.slice(0, width);
  }
  out.push(line);
  return out;
}

const blend = (a: Palette, b: Palette, k: number): Palette => { const p = { name: b.name } as Palette; for (const t of TOKENS) p[t] = mix(a[t], b[t], k); return p; };

/** Moves everything on by a moment, the camera included. */
export function step(s: Shop, dt: number, o: { pin: Spot | null; small: boolean; lean?: { x: number; y: number } }) {
  const film = s.film, still = s.still;
  if (!film) return;
  s.t += dt; s.budget = 1;
  const t = s.t, dye = still ? 1 : clamp((t - s.dyeAt) / 0.9);
  s.pal = dye >= 1 ? film.palette : blend(s.from, film.palette, glide(dye));

  for (const r of ROLES) {
    const st = s.st[r], goal = st.n || s.wrapAt !== null ? 1 : 0;
    st.on = still ? goal : st.on + (goal - st.on) * (1 - Math.exp(-dt * 6));
    st.energy *= Math.exp(-dt * 1.6);
    if (st.n && !st.wait) st.phase += dt * (0.5 + st.energy);
    const owed = s.owed[r];
    // Small change is saved up: a coin shows once it comes to a cent, or when that agent is done.
    if (owed && (owed >= 0.01 || !st.n) && !still && !s.fx.some((f) => f.kind === 'coin' && f.tint === r && t - f.born < 1.4)) {
      const [x, y] = world(ROOM_OF[r], ...STAND[r]);
      s.fx.push({ kind: 'coin', x, y, vx: 0, vy: -70, born: t, life: 1.9, tint: r, spin: 0, text: cents(owed) }); delete s.owed[r];
    }
  }
  const total = s.wrap.reduce((n, l) => n + l.length + 1, 0);
  s.shown = still ? total : Math.min(total, s.shown + dt * Math.max(16, (total - s.shown) * 2.5));
  s.bays.forEach((id, b) => {
    const rec = id ? s.scenes.get(id) : undefined;
    if (id && (!rec || (!ACTIVE.includes(rec.stage) && t - rec.at > 1.7))) { if (rec) rec.bay = -1; s.bays[b] = null; }
    s.open[b] = still ? (s.bays[b] ? 1 : 0) : s.open[b] + ((s.bays[b] ? 1 : 0) - s.open[b]) * (1 - Math.exp(-dt * 5));
  });
  for (const f of s.fx) { if (t < f.born || f.kind === 'page') continue; f.x += f.vx * dt; f.y += f.vy * dt; if (f.kind === 'scrap') f.vy += 900 * dt; }
  s.fx = s.fx.filter((f) => t - f.born < f.life);

  // The camera goes where the work is. With several rooms busy it does the rounds.
  const live = ROOMS.filter((r) => ROLES.some((role) => ROOM_OF[role] === r && s.st[role].n));
  let want: Spot = s.focus;
  if (o.pin) want = o.pin;
  else if (s.wrapAt !== null) want = 'house';
  else if (still) want = live.length === 1 ? live[0] : 'house';
  else if (s.cut && t < s.cutUntil) want = s.cut;
  else if (t < s.flyUntil || !live.length) want = 'house';
  else if (live.length === 1) want = live[0];
  else {
    const tour: Spot[] = o.small ? live : ['house', ...live];
    if (!tour.includes(s.focus) || t - s.focusAt > (s.focus === 'house' ? 3 : 5.5)) want = tour[(tour.indexOf(s.focus) + 1) % tour.length];
  }
  if (o.small && want === 'house') want = live[0] ?? s.last;
  if (want !== s.focus) { s.focus = want; s.focusAt = t; }
  if (want !== 'house') s.last = want;
  const a = aim(s.focus), c = s.cam;
  if (o.lean && !still) { a.x += (o.lean.x * 70) / a.z; a.y += (o.lean.y * 40) / a.z; }
  if (still) Object.assign(c, a, { vx: 0, vy: 0, vz: 0 });
  else for (let n = 0; n < 2; n++) {
    const f = dt / 2;
    c.vx += ((a.x - c.x) * 30 - c.vx * 10) * f; c.vy += ((a.y - c.y) * 30 - c.vy * 10) * f; c.vz += ((a.z - c.z) * 30 - c.vz * 10.5) * f;
    c.x += c.vx * f; c.y += c.vy * f; c.z = Math.max(0.3, c.z + c.vz * f);
  }
}

/** The room under a point on the canvas, which is `w` wide. */
export function roomAt(s: Shop, w: number, px: number, py: number): Room | null {
  const k = w / 1600, c = s.cam, x = (px / k - 800) / c.z + c.x, y = (py / k - 450) / c.z + c.y;
  return ROOMS.find((r) => x >= AT[r][0] && x < AT[r][0] + RW && y >= AT[r][1] && y < AT[r][1] + RH) ?? null;
}

/* ---------- paper and scissors ---------- */

const box = (g: Ctx, x: number, y: number, w: number, h: number, fill: string, r: number | number[] = 0) => { g.fillStyle = fill; g.beginPath(); if (r) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); };
const dot = (g: Ctx, x: number, y: number, r: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fill(); };
const poly = (g: Ctx, pts: number[], fill: string) => { g.fillStyle = fill; g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };
const line = (g: Ctx, pts: number[], stroke: string, lw: number, dash?: number[]) => { g.strokeStyle = stroke; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash ?? []); g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); g.setLineDash([]); };
const words = (g: Ctx, text: string, x: number, y: number, px: number, fill: string, align: CanvasTextAlign = 'center', weight = 700) => { g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(text, x, y); };
/** Draws at a fraction of full strength, whatever the strength already is. */
const faint = (g: Ctx, k: number, draw: () => void) => { const a = g.globalAlpha; g.globalAlpha = a * clamp(k); draw(); g.globalAlpha = a; };
const rig = (g: Ctx, pal: Palette, id: string, x: number, y: number, h: number, t = 0, turn = 0, film: Film | null = null) => { const r = findRig(film, id); if (!r) return; g.save(); g.translate(x, y); g.rotate(turn); drawRig(g, r, pal, h, t); g.restore(); };
const blink = (t: number, seed: number) => { const c = (t + seed * 1.37) % 3.7; return c < 0.16 ? 1 - Math.abs(c - 0.08) / 0.08 : 0; };

type Pose = { l?: number; r?: number; look?: [number, number]; shut?: number; squash?: number; lean?: number; hop?: number; mouth?: number; sleep?: boolean };
type Hands = { l: [number, number]; r: [number, number] };
let shadeOf: Path2D | undefined;

/** One of the crew: the same little person as in the films, but with arms that can be told what to do. `l` and `r` raise an arm, from 0 hanging to about 3 straight up. */
function critter(g: Ctx, pal: Palette, tint: string, x: number, feet: number, h: number, p: Pose = {}): Hands {
  const k = h / 180, sq = p.squash ?? 1, y = feet - (p.hop ?? 0), l = p.l ?? 0.12, r = p.r ?? 0.12, dark = paint(pal, `${tint}-1`);
  const arm = (sx: number, a: number) => { g.save(); g.translate(sx, 88); g.rotate(a); box(g, -8, -6, 16, 50, dark, 8); g.restore(); };
  g.save(); g.translate(x, y); g.rotate(p.lean ?? 0); g.scale(k * (2 - sq), k * sq); g.translate(-60, -178);
  box(g, 38, 140, 14, 38, pal.ink, 7); box(g, 68, 140, 14, 38, pal.ink, 7);
  arm(16, l);
  box(g, 20, 14, 80, 138, paint(pal, tint), 40);
  g.fillStyle = dark; g.fill((shadeOf ??= new Path2D('M76 17A40 40 0 0 1 100 54V112A40 40 0 0 1 60 152A60 60 0 0 0 82 96V50A60 60 0 0 0 76 17Z')));
  g.fillStyle = paint(pal, `${tint}+2`); g.beginPath(); g.ellipse(46, 38, 12, 7, 0, 0, TAU); g.fill();
  const [lx, ly] = p.look ?? [0, 0], shut = p.sleep ? 1 : p.shut ?? 0;
  for (const ex of [47, 73]) {
    if (shut > 0.85) { g.strokeStyle = pal.ink; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.arc(ex, 62, 5, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); continue; }
    g.fillStyle = pal.ink; g.beginPath(); g.ellipse(ex + lx * 3.5, 64 + ly * 3, 6, 6 * (1 - shut), 0, 0, TAU); g.fill();
    dot(g, ex + lx * 3.5 - 1.8, 64 + ly * 3 - 2.1, 1.9 * (1 - shut), pal.paper);
  }
  if (p.mouth) { g.fillStyle = pal.ink; g.beginPath(); g.ellipse(60 + lx * 2, 87, 7, 1 + 6 * p.mouth, 0, 0, TAU); g.fill(); }
  arm(104, -r);
  g.restore();
  return { l: [x + k * (-44 - 42 * Math.sin(l)), y + k * (-90 + 42 * Math.cos(l))], r: [x + k * (44 + 42 * Math.sin(r)), y + k * (-90 + 42 * Math.cos(r))] };
}

/** How one of the crew holds themselves: cheering at the wrap, asleep with nothing to do, looking at the clock in a queue, or at work. */
function mood(s: Shop, st: Station, seed: number, working: Pose): Pose {
  if (s.wrapAt !== null) return { l: 2.7, r: 2.7, hop: s.still ? 0 : 30 * Math.abs(Math.sin((s.t - s.wrapAt) * 7 + seed * 1.9)), look: [0, -0.5], mouth: 0.8 };
  if (!st.n) return { sleep: true, lean: seed % 2 ? 0.07 : -0.07 };
  if (st.wait) return { look: [0.25, -0.9], shut: blink(s.t, seed), l: 0.1, r: 0.1 };
  return { shut: blink(s.t, seed), ...working };
}
/** What goes over a head: sleep, or the sand running in a queue. */
function above(g: Ctx, s: Shop, pal: Palette, st: Station, x: number, y: number) {
  if (s.wrapAt !== null) return;
  if (!st.n) { for (let i = 0; i < 3; i++) { const u = s.still ? i / 3 : (s.t * 0.3 + i / 3) % 1; faint(g, (1 - u) * 0.85, () => words(g, 'z', x + 30 + u * 44, y - u * 64, 20 + u * 20, pal.paper)); } return; }
  if (!st.wait) return;
  const turn = s.still ? 0 : glide(((s.t % 3) - 2.4) / 0.6) * Math.PI, sand = s.still ? 0.5 : clamp((s.t % 3) / 2.4);
  g.save(); g.translate(x, y - 34); g.rotate(turn);
  box(g, -24, -34, 48, 8, pal.paper, 4); box(g, -24, 26, 48, 8, pal.paper, 4);
  poly(g, [-18, -26, 18, -26, 0, 0], paint(pal, 'haze')); poly(g, [-18, 26, 18, 26, 0, 0], paint(pal, 'haze'));
  poly(g, [-18 * (1 - sand), -26 + 26 * sand, 18 * (1 - sand), -26 + 26 * sand, 0, 0], pal.sun); poly(g, [-18, 26, 18, 26, 0, 26 - 22 * sand], pal.sun);
  g.restore();
}
function scissors(g: Ctx, pal: Palette, x: number, y: number, turn: number, open: number, k = 1) {
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(k, k);
  for (const side of [-1, 1]) { g.save(); g.rotate(side * open * 0.5); poly(g, [-4, -3 * side, 40, 0, -4, 5 * side], paint(pal, 'paper-2')); g.strokeStyle = pal.hot; g.lineWidth = 5; g.beginPath(); g.arc(-15, 9 * side, 9, 0, TAU); g.stroke(); g.restore(); }
  dot(g, 0, 0, 3.5, pal.ink);
  g.restore();
}
function shell(g: Ctx, pal: Palette, wall: string, floor: string) {
  box(g, 0, 0, RW, RH, paint(pal, wall)); box(g, 0, GY, RW, RH - GY, paint(pal, floor));
  faint(g, 0.22, () => box(g, 0, GY, RW, 7, pal.ink));
}
const bare = (set: SetKind, seed: number): Scene => ({ id: 'set', title: '', intent: '', set, seed, beats: [{ id: 'b', say: '', sec: 4 }], actors: [], camera: [], transition: 'cut', stage: 'ready' });

/** A small picture of a scene, painted once and kept. At most one new one a frame. */
function thumb(s: Shop, key: string, film: Pick<Film, 'rigs' | 'palette'>, scene: Scene, at: number): HTMLCanvasElement | null {
  const hit = s.thumbs.get(key);
  if (hit) return hit;
  if (s.budget <= 0) return null;
  s.budget--;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 320; c.height = 180;
  if (!g) return null;
  g.scale(0.2, 0.2);
  try { drawScene(g, film, scene, at); } catch { /* a scene half made is still worth a blank frame */ }
  if (s.thumbs.size > 80) s.thumbs.delete(s.thumbs.keys().next().value!);
  s.thumbs.set(key, c);
  return c;
}
const poster = (s: Shop, film: Film, sc: Scene, frame: number) => thumb(s, `${sc.id}/${sc.stage}/${sc.actors.length}/${film.rigs.length}/${film.palette.name}/${frame}`, film, sc, frame === 1 ? posterTime(sc) : sceneLength(sc) * (0.25 + frame * 0.3));
const picture = (g: Ctx, img: HTMLCanvasElement | null, x: number, y: number, w: number, h: number, blank: string) => { if (img) g.drawImage(img, x, y, w, h); else box(g, x, y, w, h, blank); };

/* ---------- the rooms ---------- */

type Draw = (g: Ctx, s: Shop, pal: Palette, fine: boolean) => void;
const SPINES = ['far', 'mid', 'hot', 'cool', 'leaf', 'sun', 'haze', 'paper-1'];

/** The researcher reads. What they find goes up on the board, in their own words. */
const library: Draw = (g, s, pal, fine) => {
  const st = s.st.researcher, t = s.t, work = st.n > 0 && !st.wait, off = !!s.film && !s.film.options.research;
  shell(g, pal, 'dusk', 'near');
  const r = rng(11), pulled = Math.floor(st.phase * 0.8);
  for (let row = 0; row < 3; row++) {
    const y = 150 + row * 118;
    box(g, 36, y, 564, 12, paint(pal, 'near-1'), 4);
    for (let x = 46, i = 0; x < 566; i++) {
      const bw = 20 + r() * 20, bh = 60 + r() * 40, out = work && (pulled * 5 + row * 3) % 17 === i ? 16 * Math.sin(((st.phase * 0.8) % 1) * Math.PI) : 0;
      box(g, x, y - bh - out, bw - 4, bh, paint(pal, SPINES[Math.floor(r() * SPINES.length)]), 3);
      x += bw + (r() < 0.14 ? 24 : 0);
    }
  }
  box(g, 632, 44, 336, 262, paint(pal, 'near-1'), 12); box(g, 644, 56, 312, 238, paint(pal, 'far-2'), 6);
  const pins: number[] = [];
  s.cards.forEach((c, i) => {
    if (!c) return;
    const k = spring(t - c.born, 190, 15), cx = lerp(850, 722 + (i % 2) * 156, k), cy = lerp(360, 104 + Math.floor(i / 2) * 76, k);
    if (k <= 0) return;
    g.save(); g.translate(cx, cy); g.rotate(((hash(c.text) % 9) - 4) * 0.02 + (1 - k) * 1.4); g.scale(clamp(k, 0.2, 1.2), clamp(k, 0.2, 1.2));
    box(g, -70, -31, 140, 62, pal.paper, 5);
    if (fine) { g.font = `700 22px ${FONT}`; const fit = Math.min(1, 124 / g.measureText(c.text).width); words(g, c.text, 0, 5, 22 * fit, pal.ink); } else { box(g, -50, -6, 100, 7, paint(pal, 'haze-1'), 3); box(g, -50, 9, 64, 7, paint(pal, 'haze-1'), 3); }
    dot(g, 0, -21, 6, pal.hot);
    g.restore();
    pins.push(i, cx, cy - 21);
  });
  // Red thread from one finding to the next, in the order they turned up.
  const order = Array.from({ length: pins.length / 3 }, (_, n) => n).sort((a, b) => (s.cards[pins[a * 3]]?.born ?? 0) - (s.cards[pins[b * 3]]?.born ?? 0));
  if (order.length > 1) line(g, order.flatMap((n) => [pins[n * 3 + 1], pins[n * 3 + 2]]), pal.hot, 3);

  const cx = 730, toss = Math.max(0, 1 - (t - Math.max(...s.cards.map((c) => c?.born ?? -9))) / 0.45), pose = mood(s, st, 1, { look: [0.55 + Math.sin(st.phase * 5) * 0.4, 0.75 - toss], l: 0.2, r: 0.95 + 1.5 * toss + 0.08 * Math.sin(st.phase * 5), lean: 0.03 });
  critter(g, pal, 'cool', cx, GY, 215, off ? { sleep: true, lean: 0.07 } : pose);
  above(g, s, pal, st, cx, 270);
  box(g, 612, 404, 362, 18, paint(pal, 'near-1'), 6); box(g, 634, 422, 16, 78, paint(pal, 'near-1')); box(g, 936, 422, 16, 78, paint(pal, 'near-1'));
  rig(g, pal, 'book', 850, 372, 62);
  if (work) { const a = ((st.phase * 0.8) % 1) * Math.PI; g.save(); g.translate(850, 372); g.transform(Math.cos(a), -0.3 * Math.sin(a), 0, 1, 0, 0); box(g, 0, -27, 44, 50, pal.paper, 3); g.restore(); }
  line(g, [950, 404, 950, 330, 918, 306], paint(pal, 'haze-1'), 7); poly(g, [880, 318, 926, 284, 944, 322], pal.sun);
  faint(g, 0.22 * st.on, () => poly(g, [884, 320, 942, 322, 972, 404, 770, 404], pal.sun));
  if (off) sign(g, pal, 'day off', 500, 250);
};

function sign(g: Ctx, pal: Palette, text: string, x: number, y: number) {
  g.save(); g.translate(x, y); g.rotate(-0.05);
  line(g, [-70, -50, 0, -90, 70, -50], pal.paper, 4); box(g, -120, -50, 240, 86, pal.paper, 12); words(g, text, 0, -5, 44, pal.ink, 'center', 800);
  g.restore();
}

/** The writer types. The paper carries what is really being written, as it comes. */
const desk: Draw = (g, s, pal, fine) => {
  const st = s.st.writer, t = s.t, work = st.n > 0 && !st.wait, pages = s.film?.scenes ?? [];
  shell(g, pal, 'dusk-1', 'near');
  box(g, 70, 70, 230, 220, paint(pal, 'paper-1'), 10); box(g, 82, 82, 206, 196, pal.night, 4);
  dot(g, 226, 136, 28, pal.sun); dot(g, 240, 126, 25, pal.night);
  for (const [x, y] of [[112, 112], [150, 210], [196, 246], [258, 232], [128, 160]]) dot(g, x, y, 3, pal.paper);
  box(g, 181, 82, 8, 196, paint(pal, 'paper-1')); box(g, 82, 176, 206, 8, paint(pal, 'paper-1'));
  // Once there is a script, its pages hang up to dry.
  if (pages.length && !st.n) {
    line(g, Array.from({ length: 13 }, (_, i) => [340 + i * 52, 62 + 26 * (1 - (i / 6 - 1) ** 2)]).flat(), paint(pal, 'haze'), 3);
    pages.forEach((_, i) => {
      const u = (i + 0.5) / pages.length, x = 360 + u * 584, y = 62 + 26 * (1 - (u * 2 - 1) ** 2);
      g.save(); g.translate(x, y); g.rotate(s.still ? 0 : Math.sin(t * 1.1 + i * 1.7) * 0.03 * st.on + ((i * 53) % 7 - 3) * 0.012);
      box(g, -27, 0, 54, 70, pal.paper, 3);
      if (fine) { words(g, String(i + 1), 0, 20, 22, pal.ink, 'center', 800); for (let n = 0; n < 3; n++) box(g, -18, 36 + n * 9, n === 2 ? 22 : 36, 4, paint(pal, 'haze-1'), 2); }
      dot(g, 0, 3, 5, pal.hot);
      g.restore();
    });
  }
  const tap = work ? Math.sin(st.phase * 17) : 0, cx = 540;
  critter(g, pal, 'sun', cx, GY, 215, mood(s, st, 2, { r: 1.22 + tap * 0.24, l: 0.25 - tap * 0.1, look: [0.9, 0.45], squash: 1 + tap * 0.012 }));
  above(g, s, pal, st, cx, 270);
  box(g, 410, 404, 560, 18, paint(pal, 'near-1'), 6); box(g, 432, 422, 16, 78, paint(pal, 'near-1')); box(g, 932, 422, 16, 78, paint(pal, 'near-1'));
  box(g, 440, 370, 36, 34, pal.cool, 6); g.strokeStyle = pal.cool; g.lineWidth = 6; g.beginPath(); g.arc(476, 386, 10, -1.2, 1.2); g.stroke();
  // The paper, and what is on it.
  let n = 0;
  const upTo = Math.floor(s.shown), seen: string[] = [];
  for (const ln of s.wrap) { if (n + ln.length >= upTo) { seen.push(ln.slice(0, upTo - n)); break; } seen.push(ln); n += ln.length + 1; }
  const last = seen.at(-1) ?? '', slide = work ? (0.5 - last.length / 21) * 42 : 0, tall = (64 + Math.min(5, Math.max(1, seen.length)) * 34) * st.on;
  box(g, 664 + slide, 300 - tall, 256, tall + 8, pal.paper, 4);
  if (st.on > 0.6) seen.slice(-5).forEach((ln, i, all) => {
    const y = 280 - (all.length - 1 - i) * 34;
    if (fine) words(g, ln, 680 + slide, y, 22, pal.ink, 'left', 600); else box(g, 680 + slide, y - 5, ln.length * 10.5, 9, paint(pal, 'haze-1'), 4);
  });
  box(g, 642 + slide, 296, 300, 20, pal.ink, 10); dot(g, 642 + slide, 306, 14, pal.ink); dot(g, 942 + slide, 306, 14, pal.ink);
  box(g, 668, 314, 248, 82, paint(pal, 'hot-1'), 16); box(g, 686, 328, 212, 24, paint(pal, 'hot-2'), 8);
  const key = work ? Math.floor(st.phase * 17 / Math.PI) * 7 % 9 : -1;
  for (let i = 0; i < 9; i++) dot(g, 696 + i * 24, i === key && tap > 0 ? 379 : 374, 8, pal.paper);
  if (work && tap > 0.5) line(g, [792, 340, 792 + (key - 4) * 3, 316], pal.paper, 4);
  poly(g, [330, GY, 400, GY, 390, 436, 340, 436], paint(pal, 'haze-1')); dot(g, 356, 436, 13, pal.paper); dot(g, 378, 432, 11, paint(pal, 'paper-1'));
};

const TRY: SetKind[] = ['sky', 'night', 'ocean', 'city', 'forest', 'space', 'shore', 'desert'];
const INKS = Object.values(PALETTES);

/** The art director tries looks on a canvas until one is right, then the whole house takes its colours. */
const loft: Draw = (g, s, pal) => {
  const st = s.st.director, t = s.t, work = st.n > 0 && !st.wait, film = s.film, chosen = !!film?.look, turn = st.phase / 1.5, i = Math.floor(turn), u = clamp((turn - i) * 1.6);
  shell(g, pal, 'night+1', 'near');
  INKS.forEach((p, n) => {
    const pick = work ? i % INKS.length === n : chosen && p.name === film!.palette.name;
    g.save(); g.translate(700 + (n % 3) * 106, 96 + Math.floor(n / 3) * 88 - (pick && work ? 8 * Math.sin(u * Math.PI) : 0)); g.rotate((((n * 37) % 7) - 3) * 0.014);
    if (pick) box(g, -53, -40, 106, 80, pal.paper, 10);
    (['night', 'mid', 'sun', 'hot', 'cool'] as const).forEach((c, j) => box(g, -45 + j * 18, -32, 18.5, 64, p[c]));
    g.restore();
  });
  for (const [x0, x1] of [[200, 152], [500, 548], [350, 350]]) line(g, [x0, 360, x1, GY], paint(pal, 'haze-1'), 11);
  box(g, 98, 78, 504, 294, pal.paper, 8);
  const X = 110, Y = 90, PW = 480, PH = 270, view = (set: SetKind, p: Palette, seed = 3) => thumb(s, `set/${set}/${seed}/${p.name}`, { rigs: [], palette: p }, bare(set, seed), 1);
  let roller: [number, number] | null = null;
  if (work) {
    picture(g, view(TRY[(i + TRY.length - 1) % TRY.length], INKS[(i + INKS.length - 1) % INKS.length]), X, Y, PW, PH, pal.dusk);
    g.save(); g.beginPath(); g.rect(X, Y, PW * u, PH); g.clip(); picture(g, view(TRY[i % TRY.length], INKS[i % INKS.length]), X, Y, PW, PH, pal.haze); g.restore();
    if (u < 1) roller = [X + PW * u, Y + 50 + 170 * Math.abs(Math.sin(u * 7))];
  } else if (film && chosen && film.scenes.length) {
    const sc = film.scenes[s.still || st.on < 0.5 ? 0 : Math.floor(t / 4) % film.scenes.length];
    picture(g, view(sc.set, film.palette, sc.seed), X, Y, PW, PH, pal.dusk);
  } else { box(g, X, Y, PW, PH, paint(pal, 'paper-1')); line(g, [X + 150, Y + 80, X + 330, Y + 190], paint(pal, 'haze'), 4, [10, 12]); line(g, [X + 330, Y + 80, X + 150, Y + 190], paint(pal, 'haze'), 4, [10, 12]); }
  const cx = 668, hands = critter(g, pal, 'far', cx, GY, 215, mood(s, st, 3, { l: 1.75 + Math.sin(st.phase * 4.2) * 0.3, r: 0.3, look: [-0.9, -0.2], lean: -0.05 }));
  above(g, s, pal, st, cx, 270);
  if (roller) { line(g, [hands.l[0], hands.l[1], roller[0], roller[1]], paint(pal, 'haze-1'), 7); box(g, roller[0] - 11, roller[1] - 38, 22, 76, pal.paper, 11); }
  ['sun', 'hot', 'cool', 'leaf'].forEach((c, n) => {
    const x = 716 + n * 66;
    box(g, x, 448, 54, 52, paint(pal, 'paper-2'), 6); g.fillStyle = paint(pal, c); g.beginPath(); g.ellipse(x + 27, 450, 27, 8, 0, 0, TAU); g.fill();
    box(g, x + 10, 452, 10, 16 + ((n * 7) % 12), paint(pal, c), 5);
  });
};

/** The illustrators cut. Each finished cut-out is the real one, and it goes up on the wall. */
const cutting: Draw = (g, s, pal, fine) => {
  const st = s.st.illustrator, t = s.t, film = s.film, props = film?.props ?? [], flying: (() => void)[] = [];
  shell(g, pal, 'dusk', 'near');
  box(g, 40, 36, 920, 226, paint(pal, 'haze'), 12);
  if (fine) faint(g, 0.16, () => { for (let y = 62; y < 250; y += 44) for (let x = 70; x < 950; x += 58) dot(g, x, y, 3, pal.ink); });
  props.forEach((p, i) => {
    const [hx, hy, cw, ch] = HOOK(i, props.length), rec = s.props.get(p.id), art = p.status === 'done' ? findRig(film, p.id) : undefined, age = t - (rec?.at ?? -99), room = ch - (fine ? 44 : 16);
    if (art) {
      const tall = Math.min(room, ((cw - 30) * art.h) / art.w), k = glide(age / 0.85), from = rec && rec.board >= 0 ? BOARD(rec.board) : [hx, hy + 200], pop = spring(age, 170, 12);
      const put = () => { g.save(); g.translate(lerp(from[0], hx, k), lerp(from[1], hy - (fine ? 12 : 0), k) - 150 * Math.sin(k * Math.PI)); g.rotate((1 - k) * -0.5); g.scale(0.4 + 0.6 * pop, 0.4 + 0.6 * pop); drawRig(g, art, pal, tall, t * 0.6); g.restore(); };
      if (k < 1) flying.push(put); else put();
    } else if (p.status === 'failed') {
      g.save(); g.translate(hx, hy - 8); g.rotate(0.2); poly(g, [-30, -24, 26, -30, 34, 18, -8, 30, -34, 8], paint(pal, 'paper-1')); line(g, [-12, -10, 12, 12], pal.hot, 7); line(g, [12, -10, -12, 12], pal.hot, 7); g.restore();
    } else { g.strokeStyle = pal.ink; g.lineWidth = 4; g.setLineDash([9, 9]); faint(g, 0.4, () => { g.beginPath(); g.ellipse(hx, hy - 8, Math.min(60, cw * 0.3), Math.min(40, room * 0.42), 0, 0, TAU); g.stroke(); }); g.setLineDash([]); }
    if (fine) { g.font = `600 19px ${FONT}`; const name = p.name.length > 18 ? `${p.name.slice(0, 17)}\u2026` : p.name, fit = Math.min(1, (cw - 16) / g.measureText(name).width); words(g, name, hx, hy + ch / 2 - 16, 19 * fit, pal.ink, 'center', 600); }
  });
  const busy = s.boards.some(Boolean);
  if (!busy) { critter(g, pal, 'leaf', 276, GY, 190, mood(s, st, 4, {})); above(g, s, pal, st, 276, 300); }
  for (let b = 0; b < 3; b++) {
    // Each has their own place in the queue, so one can be cutting while the next still waits.
    const [bx, by] = BOARD(b), on = !!s.boards[b], mine = { ...st, wait: s.jobs.find((j) => j.id === s.boards[b])?.tail === 'waiting for a turn' }, ph = st.phase * 0.9 + b * 1.7, around = ph % TAU, snip = mine.wait ? 0 : Math.abs(Math.sin(st.phase * 8 + b));
    if (on) { const cx = bx + 146; critter(g, pal, 'leaf', cx, GY, 190, mood(s, mine, 4 + b, { l: 1.35 + 0.35 * snip, r: 0.2, look: [-0.9, 0.2], squash: 1 + 0.015 * snip })); above(g, s, pal, mine, cx, 300); }
    g.save(); g.translate(bx, by); g.rotate(-0.04 + b * 0.03);
    box(g, -104, -70, 208, 138, paint(pal, 'far-1'), 8);
    if (on) {
      box(g, -90, -58, 180, 114, pal.paper, 4);
      const seed = hash(s.boards[b]!) % 60, at = (a: number): [number, number] => { const r = 36 + 8 * Math.sin(3 * a + seed) + 5 * Math.sin(5 * a + seed * 2.3); return [Math.cos(a) * r * 1.5, Math.sin(a) * r]; };
      const ring = (to: number) => Array.from({ length: Math.ceil(to / 0.12) + 1 }, (_, n) => at(Math.min(to, n * 0.12))).flat();
      faint(g, 0.4, () => line(g, ring(TAU), pal.ink, 3, [7, 8]));
      line(g, ring(around), pal.ink, 4);
      const [px, py] = at(around), [qx, qy] = at(around + 0.05);
      if (!mine.wait) scissors(g, pal, px, py, Math.atan2(qy - py, qx - px) + Math.PI, 0.25 + 0.7 * snip);
    }
    g.restore();
  }
  box(g, 20, 438, 960, 18, paint(pal, 'near-1'), 6); box(g, 60, 456, 18, 44, paint(pal, 'near-1')); box(g, 922, 456, 18, 44, paint(pal, 'near-1'));
  flying.forEach((put) => put());
};

/** The animators stage each scene in a little theatre, the critic looks it over, and it is sent back or passed. */
const floor: Draw = (g, s, pal, fine) => {
  const A = s.st.animator, C = s.st.critic, t = s.t, film = s.film, scenes = film?.scenes ?? [], n = scenes.length, flying: (() => void)[] = [];
  shell(g, pal, 'night', 'near');
  box(g, 30, 22, 668, 96, pal.ink, 10);
  faint(g, 0.5, () => { for (let x = 44; x < 686; x += 30) { box(g, x, 27, 12, 8, pal.paper, 2); box(g, x, 105, 12, 8, pal.paper, 2); } });
  scenes.forEach((sc, i) => {
    const [x, y, cw, ch] = CELL(i, n), rec = s.scenes.get(sc.id), landing = !!rec && rec.bay >= 0 && t - rec.at < 1.45;
    if (sc.stage === 'ready' && !landing) picture(g, poster(s, film!, sc, 1), x, y, cw, ch, pal.dusk);
    else {
      box(g, x, y, cw, ch, paint(pal, sc.stage === 'failed' ? 'hot-2' : 'dusk'), 4);
      if (rec && rec.bay >= 0 && !landing) { g.strokeStyle = pal.sun; g.lineWidth = 5; g.strokeRect(x, y, cw, ch); }
      if (fine) faint(g, 0.7, () => words(g, sc.stage === 'failed' ? '\u00d7' : String(i + 1), x + cw / 2, y + ch / 2 + 2, Math.min(30, ch * 0.56), pal.paper));
    }
  });
  for (let b = 0; b < 3; b++) {
    const cx = BAY(b), id = s.bays[b], sc = id ? scenes.find((x) => x.id === id) : undefined, rec = id ? s.scenes.get(id) : undefined, age = rec ? t - rec.at : 99;
    const SW = 224, SH = 126, SX = cx - SW / 2, SY = 192, o = s.open[b];
    line(g, [cx - 86, 336, cx - 106, GY], paint(pal, 'far-2'), 10); line(g, [cx + 86, 336, cx + 106, GY], paint(pal, 'far-2'), 10);
    box(g, cx - 130, 168, 260, 172, paint(pal, 'far-1'), 14); box(g, SX, SY, SW, SH, pal.ink);
    if (sc && film) {
      const making = sc.stage === 'animating' || sc.stage === 'revising', gone = sc.stage === 'ready' && age > 0.5;
      if (!gone) picture(g, poster(s, film, sc, sc.stage === 'reviewing' && !s.still ? Math.floor(t * 2.2) % 3 : 1), SX, SY, SW, SH, pal.dusk);
      if (sc.stage === 'animating' && !sc.actors.length) for (let m = 0; m < 3; m++) {
        // Marks on the boards, and the strings things will hang from.
        const mx = SX + 42 + m * 70, my = SY + 58 + ((m * 37) % 40), sway = s.still ? 0 : Math.sin(A.phase * 3 + m * 2) * 8;
        faint(g, 0.75, () => { line(g, [mx + sway, SY, mx, my - 16], pal.paper, 2); line(g, [mx - 12, my - 12, mx + 12, my + 12], pal.paper, 4, [6, 6]); line(g, [mx + 12, my - 12, mx - 12, my + 12], pal.paper, 4, [6, 6]); });
      }
      if (sc.stage === 'reviewing') { const sx = cx + (s.still ? 0 : Math.sin(C.phase * 1.6 + b) * 70); faint(g, 0.2, () => poly(g, [cx - 16, 118, cx + 16, 118, sx + 62, SY + SH, sx - 62, SY + SH], pal.sun)); }
      if (sc.stage === 'revising') for (let m = 0; m < 2; m++) { const k = spring(age - m * 0.12, 200, 13); g.save(); g.translate(SX + 34 + m * 46, SY + 30 + m * 14); g.rotate(-0.12 + m * 0.22); g.scale(k, k); box(g, -20, -20, 40, 40, pal.hot, 3); line(g, [-9, -6, 9, -6], pal.paper, 3); line(g, [-9, 4, 5, 4], pal.paper, 3); g.restore(); }
      if (sc.stage === 'failed') { line(g, [cx - 30, SY + 36, cx + 30, SY + 100], pal.hot, 12); line(g, [cx + 30, SY + 36, cx - 30, SY + 100], pal.hot, 12); }
      if (sc.stage === 'ready') {
        // Passed: stamped, then up onto the strip with the rest of the film.
        const i = scenes.indexOf(sc), [tx, ty, cw, ch] = CELL(i, n), k = glide((age - 0.5) / 0.85), stamp = spring(age, 240, 13), img = poster(s, film, sc, 1);
        flying.push(() => {
          if (age > 0.5 && k < 1) picture(g, img, lerp(SX, tx, k), lerp(SY, ty, k) - 60 * Math.sin(k * Math.PI), lerp(SW, cw, k), lerp(SH, ch, k), pal.dusk);
          if (age < 1.3) faint(g, clamp((1.3 - age) / 0.25), () => { g.save(); g.translate(cx, SY + SH / 2); g.rotate(-0.2); g.scale(2.4 - 1.4 * stamp, 2.4 - 1.4 * stamp); dot(g, 0, 0, 46, pal.leaf); line(g, [-20, 2, -6, 17, 22, -15], pal.paper, 10); g.restore(); });
        });
      }
      if (making) {
        const x = cx - 112, mine = { ...A, wait: s.jobs.find((j) => j.role === 'animator' && j.label.endsWith(sc.title))?.tail === 'waiting for a turn' }, pump = mine.wait ? 0 : Math.sin(A.phase * 9 + b * 2), hands = critter(g, pal, 'hot', x, GY, 172, mood(s, mine, 7 + b, { l: 0.4 + 0.3 * pump, r: 1.9 + 0.5 * pump, look: [0.8, -0.5], squash: 1 + 0.02 * pump, hop: 26 * (1 - spring(age, 140, 12)) }));
        above(g, s, pal, mine, x, 322);
        rig(g, pal, 'gear', cx + 126, 316, 54, 0, A.phase * 2.2);
        if (!mine.wait && s.wrapAt === null) { line(g, [hands.r[0], hands.r[1], hands.r[0] + 22, hands.r[1] - 26], paint(pal, 'paper-2'), 8); dot(g, hands.r[0] + 26, hands.r[1] - 31, 11, paint(pal, 'paper-2')); dot(g, hands.r[0] + 30, hands.r[1] - 36, 5, paint(pal, 'far-1')); }
      }
      if (sc.stage === 'reviewing') {
        const x = cx + 112, peer: Pose = { l: 2.25 + 0.12 * Math.sin(C.phase * 2.4), r: 0.2, look: [-0.9, -0.7], lean: -0.09, hop: 26 * (1 - spring(age, 140, 12)) };
        const hands = critter(g, pal, 'haze', x, GY, 172, C.n ? mood(s, C, 11 + b, peer) : peer);
        if (C.n) above(g, s, pal, C, x, 322);
        if (C.n && !C.wait && s.wrapAt === null) { line(g, [hands.l[0], hands.l[1], hands.l[0] - 14, hands.l[1] - 20], pal.sun, 7); g.strokeStyle = pal.paper; g.lineWidth = 6; g.beginPath(); g.arc(hands.l[0] - 26, hands.l[1] - 38, 20, 0, TAU); g.stroke(); faint(g, 0.3, () => dot(g, hands.l[0] - 26, hands.l[1] - 38, 17, pal.cool)); }
      }
    }
    const half = (SW / 2) * (1 - o * 0.84);
    for (const side of [0, 1]) { const x = side ? SX + SW - half : SX; box(g, x, SY, half, SH, paint(pal, 'hot-1')); faint(g, 0.3, () => { for (let f = 14; f < half; f += 22) box(g, side ? x + half - f : x + f - 4, SY, 4, SH, pal.ink); }); }
    box(g, cx - 130, 168, 260, 26, pal.hot, [14, 14, 0, 0]);
    for (let f = 0; f < 6; f++) dot(g, SX + 19 + f * 37.2, 194, 19, pal.hot);
  }
  flying.forEach((put) => put());
  if (!s.bays.some((id) => { const sc = scenes.find((x) => x.id === id); return sc && sc.stage !== 'reviewing'; })) { critter(g, pal, 'hot', BAY(0) - 112, GY, 172, mood(s, A, 7, {})); if (!A.n) above(g, s, pal, A, BAY(0) - 112, 322); }
  if (!s.bays.some((id) => scenes.find((x) => x.id === id)?.stage === 'reviewing')) { critter(g, pal, 'haze', BAY(2) + 112, GY, 172, mood(s, C, 11, {})); if (!C.n) above(g, s, pal, C, BAY(2) + 112, 322); }
};

/** The narrator reads into the tape. The count is the lines really recorded. */
const booth: Draw = (g, s, pal, fine) => {
  const st = s.st.narrator, work = st.n > 0 && !st.wait, off = !!s.film && !s.film.options.narrate, [done, total] = s.read;
  shell(g, pal, 'near', 'near-1');
  for (let y = 56, row = 0; y < 420; y += 62, row++) for (let x = 56 + (row % 2) * 40; x < 960; x += 80) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); box(g, -15, -15, 30, 30, paint(pal, 'near+1'), 4); g.restore(); }
  if (work && !s.still) faint(g, 0.2 + 0.12 * Math.sin(s.t * 3), () => box(g, 360, 24, 280, 100, pal.hot, 24));
  box(g, 372, 36, 256, 76, pal.ink, 14); box(g, 382, 46, 236, 56, work ? pal.hot : paint(pal, 'near+1'), 8);
  words(g, 'ON AIR', 500, 76, 40, work ? pal.paper : paint(pal, 'near-1'), 'center', 800);
  box(g, 640, 250, 322, 250, paint(pal, 'dusk'), 16); box(g, 656, 266, 290, 122, pal.night, 10);
  line(g, [720, 372, 800, 384, 882, 372], pal.ink, 5);
  for (const [x, dir] of [[720, 1], [882, -1]]) {
    dot(g, x, 326, 46, paint(pal, 'paper-1'));
    for (let n = 0; n < 3; n++) { const a = st.phase * 2.2 * dir + (n * TAU) / 3; dot(g, x + Math.cos(a) * 25, 326 + Math.sin(a) * 25, 11, pal.night); }
    dot(g, x, 326, 9, pal.ink);
  }
  if (total) { faint(g, 0.5, () => box(g, 668, 402, 266, 14, pal.ink, 7)); box(g, 668, 402, Math.max(14, 266 * clamp(done / total)), 14, pal.sun, 7); if (fine) words(g, `${done} of ${total} lines`, 668, 434, 21, pal.paper, 'left', 600); }
  for (let n = 0; n < 9; n++) { const h = work ? 8 + 30 * Math.abs(Math.sin(st.phase * 5.2 + n * 1.3) * Math.sin(st.phase * 2.1 + n)) : 6; box(g, 668 + n * 30, 486 - h, 22, h, n > 6 ? pal.hot : pal.sun, 4); }
  const cx = 250, talk = work ? Math.abs(Math.sin(st.phase * 6.3)) * (0.4 + 0.6 * Math.abs(Math.sin(st.phase * 1.7 + 1))) : 0;
  const hands = critter(g, pal, 'paper', cx, GY, 215, off ? { sleep: true, lean: -0.07 } : mood(s, st, 5, { mouth: 0.15 + talk * 0.85, l: 1.15, r: 0.2, look: [0.7, 0.15], squash: 1 + talk * 0.02 }));
  g.strokeStyle = pal.ink; g.lineWidth = 9; g.beginPath(); g.arc(cx, 352, 56, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); box(g, cx - 66, 336, 20, 44, pal.hot, 9); box(g, cx + 46, 336, 20, 44, pal.hot, 9);
  above(g, s, pal, st, cx, 262);
  if (st.n && !off && s.wrapAt === null) { g.save(); g.translate(hands.l[0] - 8, hands.l[1] - 30); g.rotate(-0.16); box(g, -30, -40, 60, 78, pal.paper, 4); for (let n = 0; n < 4; n++) box(g, -20, -26 + n * 14, n === 3 ? 22 : 40, 5, paint(pal, 'haze-1'), 2); g.restore(); }
  line(g, [470, GY, 470, 424, 412, 394], paint(pal, 'haze-1'), 8); box(g, 438, GY - 8, 64, 10, paint(pal, 'haze-1'), 5);
  box(g, 350, 376, 66, 36, paint(pal, 'paper-1'), 18); for (let n = 0; n < 3; n++) box(g, 362 + n * 12, 382, 4, 24, paint(pal, 'haze-1'), 2);
  g.strokeStyle = pal.paper; g.lineWidth = 4; faint(g, 0.7, () => { g.beginPath(); g.arc(334, 394, 28, 0, TAU); g.stroke(); }); faint(g, 0.14, () => dot(g, 334, 394, 26, pal.paper));
  if (work && !s.still) for (let n = 0; n < 3; n++) { const u = (st.phase * 0.9 + n / 3) % 1; g.strokeStyle = pal.paper; g.lineWidth = 5; faint(g, (1 - u) * 0.8 * (0.3 + talk), () => { g.beginPath(); g.arc(cx + 30, 396, 22 + u * 52, -0.55, 0.55); g.stroke(); }); }
  if (off) sign(g, pal, 'day off', 500, 250);
};

/** The editor sits under the roof and only wakes when a change is asked for. */
const attic: Draw = (g, s, pal) => {
  const st = s.st.editor, t = s.t, work = st.n > 0 && !st.wait, film = s.film, sc = st.n ? film?.scenes.find((x) => x.stage === 'revising') : undefined;
  shell(g, pal, 'haze', 'near');
  dot(g, 500, 166, 52, pal.paper); dot(g, 500, 166, 42, pal.night); dot(g, 514, 154, 12, pal.sun); box(g, 496, 124, 8, 84, pal.paper); box(g, 458, 162, 84, 8, pal.paper);
  line(g, Array.from({ length: 9 }, (_, i) => [140 + i * 90, 262 + 18 * (1 - (i / 4 - 1) ** 2)]).flat(), paint(pal, 'near'), 3);
  for (let i = 0; i < 6; i++) {
    const u = (i + 0.5) / 6, x = 160 + u * 680;
    g.save(); g.translate(x, 262 + 18 * (1 - (u * 2 - 1) ** 2)); g.rotate(s.still ? 0 : Math.sin(t * 0.9 + i * 1.9) * 0.05 * st.on);
    box(g, -13, 0, 26, 94, pal.ink, 3); for (let j = 0; j < 4; j++) box(g, -8, 8 + j * 21, 16, 14, paint(pal, ['sun', 'cool', 'hot', 'leaf'][(i + j) % 4]), 2); dot(g, 0, 2, 5, pal.hot);
    g.restore();
  }
  box(g, 158, 432, 40, 68, pal.ink); box(g, 70, 300, 216, 136, pal.ink, 12);
  if (sc && film) picture(g, poster(s, film, sc, 1), 82, 312, 192, 108, pal.dusk); else box(g, 82, 312, 192, 108, paint(pal, 'night+1'), 4);
  const cx = 560, snip = work ? Math.abs(Math.sin(st.phase * 7)) : 0, hands = critter(g, pal, 'mid', cx, GY, 215, mood(s, st, 6, { r: 0.95 + 0.2 * snip, l: 0.8 - 0.2 * snip, look: [0.3, 0.9], squash: 1 + 0.012 * snip }));
  above(g, s, pal, st, cx, 270);
  box(g, 310, 410, 500, 18, paint(pal, 'near-1'), 6); box(g, 332, 428, 16, 72, paint(pal, 'near-1')); box(g, 772, 428, 16, 72, paint(pal, 'near-1'));
  box(g, 400, 396, 320, 14, pal.ink, 3); faint(g, 0.6, () => { for (let x = 408; x < 716; x += 18) box(g, x - ((st.phase * 40) % 18) + 9, 400, 8, 6, pal.paper, 1); });
  for (const [x, dir] of [[400, 1], [720, -1]]) {
    dot(g, x, 362, 48, pal.ink); dot(g, x, 362, 22 + dir * 8, paint(pal, 'near+1'));
    for (let n = 0; n < 3; n++) { const a = st.phase * 2 + (n * TAU) / 3; dot(g, x + Math.cos(a) * 34, 362 + Math.sin(a) * 34, 8, pal.haze); }
    dot(g, x, 362, 9, pal.paper);
  }
  box(g, 528, 380, 64, 32, pal.sun, 6);
  if (st.n && s.wrapAt === null) scissors(g, pal, hands.r[0] + 6, hands.r[1] + 4, Math.PI * 0.62, 0.2 + 0.8 * snip, 1.1);
  box(g, 836, 432, 124, 68, paint(pal, 'far-1'), 10); box(g, 836, 452, 124, 8, paint(pal, 'far-2')); box(g, 888, 446, 20, 20, pal.sun, 4);
  line(g, [300, 114, 300, 190], pal.ink, 4); poly(g, [272, 214, 328, 214, 314, 186, 286, 186], pal.hot);
  faint(g, 0.2 * st.on, () => poly(g, [276, 214, 324, 214, 420, 410, 180, 410], pal.sun));
};

const DRAW: Record<Room, Draw> = { attic, library, desk, loft, cutting, floor, booth };
const UNDER_ROOF = [0, RH, 0, 210, 500, 50, 1000, 210, 1000, RH];

/* ---------- the house ---------- */

export function drawShop(g: Ctx, s: Shop, w: number, h: number) {
  const k = w / 1600, pal = s.pal, c = s.cam, t = s.t, fine = c.z * k > 0.62, lit = (r: Room) => Math.max(...ROLES.filter((role) => ROOM_OF[role] === r).map((role) => s.st[role].on));
  g.save();
  box(g, 0, 0, w, h, pal.night);
  g.scale(k, k); g.translate(800, 450); g.scale(c.z, c.z); g.translate(-c.x, -c.y);
  const x0 = c.x - 800 / c.z, x1 = c.x + 800 / c.z, y0 = c.y - 450 / c.z, y1 = c.y + 450 / c.z;

  const sky = rng(5);
  faint(g, 0.55, () => { for (let i = 0; i < 46; i++) dot(g, sky() * 3600 - 200, sky() * 560 - 60, 2 + sky() * 4, pal.paper); });
  box(g, -1600, 1750, 6400, 900, paint(pal, 'near'));
  box(g, 2380, 236, 124, 280, paint(pal, 'far-1'), 6); box(g, 2364, 222, 156, 32, paint(pal, 'far-2'), 6);
  // Smoke from the chimney while anyone is at work.
  const alive = s.jobs.length > 0 && !s.still;
  if (alive) for (let i = 0; i < 4; i++) { const u = (t * 0.11 + i / 4) % 1; faint(g, (1 - u) * 0.34, () => dot(g, 2442 + Math.sin(u * 5 + i) * 30 + u * 70, 214 - u * 250, 26 + u * 44, pal.paper)); }
  poly(g, [16, 626, 1600, 92, 3184, 626], paint(pal, 'mid-1')); line(g, [16, 626, 1600, 92, 3184, 626], paint(pal, 'mid-2'), 18);
  box(g, 80, 612, 3040, 1158, pal.ink);

  for (const r of ROOMS) {
    const [rx, ry] = AT[r];
    if (rx > x1 || rx + RW < x0 || ry > y1 || ry + RH < y0) continue;
    g.save(); g.translate(rx, ry); g.beginPath();
    if (r === 'attic') { for (let i = 0; i < UNDER_ROOF.length; i += 2) g.lineTo(UNDER_ROOF[i], UNDER_ROOF[i + 1]); g.closePath(); } else g.rect(10, 10, RW - 20, RH - 20);
    g.clip();
    DRAW[r](g, s, pal, fine);
    // A room nobody is using has its light off.
    faint(g, 0.66 * (1 - lit(r)), () => box(g, 0, 0, RW, RH, pal.night));
    const named = clamp((1.15 - c.z) / 0.5);
    if (named > 0) faint(g, named, () => { g.font = `700 50px ${FONT}`; const tw = g.measureText(SIGN[r]).width + 44, x = r === 'attic' ? 500 - tw / 2 : 26; box(g, x, RH - 96, tw, 70, lit(r) > 0.5 ? pal.sun : paint(pal, 'haze-1'), 14); words(g, SIGN[r], x + tw / 2, RH - 59, 50, pal.ink); });
    g.restore();
  }

  for (const f of s.fx) {
    const age = t - f.born, u = age / f.life;
    if (age < 0) continue;
    g.save();
    if (f.kind === 'page' && f.to) {
      const e = glide(u), x = lerp(f.x, f.to[0], e), y = lerp(f.y, f.to[1], e) - Math.sin(e * Math.PI) * (160 + Math.abs(f.to[0] - f.x) * 0.16);
      g.translate(x, y); g.rotate(f.spin * (1 - e) + Math.sin(age * 9) * 0.2); g.scale(1 + Math.sin(e * Math.PI) * 0.9, 1 + Math.sin(e * Math.PI) * 0.9);
      box(g, -30, -38, 60, 76, paint(pal, f.tint), 5); if (f.tint === 'paper') for (let n = 0; n < 4; n++) box(g, -20, -24 + n * 13, n === 3 ? 22 : 40, 5, paint(pal, 'haze-1'), 2);
    } else if (f.kind === 'coin') {
      g.translate(f.x, f.y); g.globalAlpha *= clamp(age / 0.15) * clamp((1 - u) / 0.3);
      const pop = 0.8 * spring(age, 220, 12); g.scale(pop, pop);
      g.font = `800 44px ${FONT}`; const tw = g.measureText(f.text ?? '').width;
      box(g, -tw / 2 - 52, -34, tw + 78, 68, pal.ink, 34); rig(g, pal, 'coin', -tw / 2 - 20, 0, 50); words(g, f.text ?? '', 16, 2, 44, pal.paper, 'center', 800);
    } else if (f.kind === 'plus') {
      g.translate(f.x, f.y); const p = Math.sin(clamp(u) * Math.PI); g.scale(p, p); g.rotate(u * 1.4);
      box(g, -16, -4, 32, 8, paint(pal, f.tint), 4); box(g, -4, -16, 8, 32, paint(pal, f.tint), 4);
    } else {
      g.translate(f.x, f.y); g.rotate(f.spin * age); g.globalAlpha *= clamp((1 - u) * 3);
      poly(g, [-11, -8, 12, -3, -3, 11], paint(pal, f.tint));
    }
    g.restore();
  }

  if (s.wrapAt !== null) {
    const k2 = s.still ? 1 : spring(t - s.wrapAt - 0.15, 150, 11);
    if (k2 > 0) { g.save(); g.translate(1600, 1168); g.rotate(-0.025); g.scale(k2, k2); box(g, -640, -98, 1280, 196, pal.ink, 30); box(g, -624, -82, 1248, 164, pal.sun, 20); words(g, 'That\u2019s a wrap', 0, 8, 150, pal.ink, 'center', 800); g.restore(); }
  }
  g.restore();
}
