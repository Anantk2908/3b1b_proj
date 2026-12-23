import { paint } from './color.ts';
import { rng } from './time.ts';
import { H, W, type Palette, type SetKind } from './types.ts';

/** Backdrops, as stacked sheets of flat colour. Each sheet sits at a depth, so moving the camera parts them. */

export type Ctx = CanvasRenderingContext2D;
export type Layer = { depth: number; draw: (g: Ctx, t: number) => void };

/**
 * When to use each set, and what is already painted on it. The art director chooses by the first,
 * the animator reads the second, so nobody hangs a second sun or stands a beach under water.
 */
export const SET_GUIDE: Record<SetKind, { use: string; has: string }> = {
  space: { use: 'planets, stars, anything beyond the air', has: 'a dark sky full of stars' },
  sky: { use: 'open country by day: a street of houses, a village, a field, the weather', has: 'a daytime sky with a sun and small clouds, hills, tiny far trees, ground along the bottom' },
  night: { use: 'the same open country after dark', has: 'a dark sky with small stars and no moon, hills, tiny far trees, ground along the bottom' },
  shore: { use: 'beaches, tides, waves, coasts, boats seen from land', has: 'a pale sky with no sun, the sea out to the horizon, sand along the bottom' },
  city: { use: 'stories about cities, traffic or crowds. Never for one house or one street of houses', has: 'a skyline of towers at dusk, a low sun, a road along the bottom' },
  ocean: { use: 'below the surface only: fish, reefs, the deep. Never for a beach, a tide or anything seen from land', has: 'water from top to bottom with no sky, shafts of light, a seabed with weed, a few small fish' },
  underground: { use: 'soil, roots, caves, buried things', has: 'layers of earth with stones, a strip of grass at the very top' },
  cells: { use: 'inside a living body', has: 'soft dark tissue with drifting cells' },
  forest: { use: 'woods, and animals that live in them', has: 'rows of tree trunks, dark leaves above, grass along the bottom' },
  desert: { use: 'heat, dust, Mars, drought', has: 'a low sun, flat-topped rocks, dunes' },
  ice: { use: 'cold places and polar nights', has: 'a dark sky with aurora, icy peaks, snow along the bottom, light snowfall' },
  room: { use: 'indoors: a desk, a lab, a home', has: 'a wall with a window and bookshelves, a floor along the bottom' },
  plain: { use: 'charts, comparisons and ideas that have no place. The right choice whenever no other set truly fits', has: 'flat colour with a few faint shapes' },
};
/** A veil of this colour, this thick, hangs between the scenery and the action. */
export const AIR: Record<SetKind, [string, number]> = {
  space: ['night-1', 0.12], sky: ['haze+2', 0.24], night: ['night', 0.22], shore: ['haze+2', 0.16], city: ['dusk', 0.42], ocean: ['cool-1', 0.16], underground: ['near', 0.14],
  cells: ['dusk', 0.3], forest: ['haze+1', 0.26], desert: ['far', 0.2], ice: ['dusk', 0.2], room: ['dusk', 0.34], plain: ['dusk', 0.3],
};

const L = -900, R = W + 900, SPAN = R - L; // sheets overhang the frame so the camera never finds an edge
const TOP = -700, BOTTOM = H + 700;
const TAU = Math.PI * 2;

const disc = (g: Ctx, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fill(); };

/** A sheet whose top edge rolls. */
function ridge(g: Ctx, y: number, amp: number, len: number, phase: number, sharp = 0) {
  g.beginPath();
  g.moveTo(L, BOTTOM);
  for (let x = L; x <= R; x += 20) {
    const u = x / len + phase;
    const roll = Math.sin(u) * 0.6 + Math.sin(u * 2.3 + 1.7) * 0.28 + Math.sin(u * 4.1 + 0.4) * 0.12;
    const peak = 1 - 2 * Math.abs(((u / TAU) * 1.6 + 100) % 1 - 0.5) * 2;
    g.lineTo(x, y - amp * (roll * (1 - sharp) + peak * sharp));
  }
  g.lineTo(R, BOTTOM);
  g.closePath();
  g.fill();
}
function bands(g: Ctx, colours: string[], from: number, to: number) {
  g.fillStyle = colours[0];
  g.fillRect(L, TOP, SPAN, BOTTOM - TOP);
  const step = (to - from) / colours.length;
  for (let i = 1; i < colours.length; i++) { g.fillStyle = colours[i]; g.fillRect(L, from + step * i, SPAN, BOTTOM); }
}
const fill = (g: Ctx, c: string) => { g.fillStyle = c; g.fillRect(L, TOP, SPAN, BOTTOM - TOP); };

type Dot = { x: number; y: number; r: number; k: number };
const scatter = (r: () => number, n: number, y0: number, y1: number, r0: number, r1: number): Dot[] =>
  Array.from({ length: n }, () => ({ x: L + r() * SPAN, y: y0 + r() * (y1 - y0), r: r0 + r() ** 2 * (r1 - r0), k: r() }));

type Build = (p: (v: string) => string, r: () => number) => Layer[];

const cloudShape = (g: Ctx, x: number, y: number, s: number) => {
  g.beginPath();
  g.arc(x - 60 * s, y, 34 * s, 0, TAU); g.arc(x - 16 * s, y - 24 * s, 46 * s, 0, TAU);
  g.arc(x + 44 * s, y - 10 * s, 38 * s, 0, TAU); g.arc(x + 88 * s, y + 6 * s, 26 * s, 0, TAU);
  g.rect(x - 60 * s, y - 4 * s, 150 * s, 38 * s);
  g.fill();
};

/** The same hills by day and by night, so a film can come back to a place after dark. */
const hills = (p: (v: string) => string, trees: Dot[], ph: number): Layer[] => [
  { depth: 0.34, draw: (g) => { g.fillStyle = p('far'); ridge(g, 600, 90, 250, ph); } },
  { depth: 0.55, draw: (g) => {
    g.fillStyle = p('mid'); ridge(g, 700, 70, 190, ph + 3);
    for (const q of trees) {
      const y = 716 - 40 * Math.sin(q.x / 190 + ph + 3) * 0.6;
      g.fillStyle = p(q.k > 0.5 ? 'mid-1' : 'mid-2');
      g.beginPath(); g.moveTo(q.x, y - 74 * q.r); g.lineTo(q.x + 22 * q.r, y + 14); g.lineTo(q.x - 22 * q.r, y + 14); g.closePath(); g.fill();
    }
  } },
  { depth: 0.9, draw: (g) => { g.fillStyle = p('near+1'); ridge(g, 800, 26, 330, ph + 5); g.fillStyle = p('near'); ridge(g, 838, 20, 260, ph + 1); } },
];

/** The sun stays near a top corner, out of the way of the action. */
const skySun = (u: number): [number, number] => [u < 0.5 ? 170 + u * 260 : 1300 + (u - 0.5) * 260, 190];
/** Where a set's own sun hangs, for whoever has to keep clear of it. */
export function sunAt(kind: SetKind, seed: number): [number, number] | null {
  if (kind === 'city') return [1130, 470];
  if (kind === 'desert') return [1080, 430];
  if (kind !== 'sky') return null;
  const r = rng(seed + 1); r();
  return skySun(r());
}

const BUILD: Record<SetKind, Build> = {
  space(p, r) {
    const far = scatter(r, 320, TOP, BOTTOM, 1.5, 3.6), near = scatter(r, 70, TOP, BOTTOM, 3, 8).slice(0, 34);
    const blobs = Array.from({ length: 4 }, (_, i) => ({ x: L + (i + r()) * (SPAN / 4), y: r() * H, r: 220 + r() * 260 }));
    return [
      { depth: 0.04, draw: (g) => {
        fill(g, p('night-1'));
        for (const b of blobs) { g.fillStyle = p('night'); disc(g, b.x, b.y, b.r * 1.5); }
        for (const b of blobs) { g.fillStyle = p('night+1'); g.globalAlpha = 0.35; disc(g, b.x + 40, b.y + 30, b.r * 0.9); disc(g, b.x + 70, b.y + 10, b.r * 0.5); g.globalAlpha = 1; }
      } },
      { depth: 0.1, draw: (g, t) => {
        g.fillStyle = p('haze');
        for (const s of far) { g.globalAlpha = 0.45 + 0.4 * Math.sin(t * (0.6 + s.k) + s.k * 40); disc(g, s.x, s.y, s.r); }
        g.globalAlpha = 1;
      } },
      { depth: 0.24, draw: (g, t) => {
        for (const s of near) {
          g.fillStyle = p(s.k > 0.7 ? 'sun' : 'paper');
          const q = s.r * (0.85 + 0.25 * Math.sin(t * (1 + s.k * 2) + s.k * 30));
          g.beginPath();
          g.moveTo(s.x, s.y - q * 2); g.quadraticCurveTo(s.x, s.y, s.x + q * 2, s.y); g.quadraticCurveTo(s.x, s.y, s.x, s.y + q * 2);
          g.quadraticCurveTo(s.x, s.y, s.x - q * 2, s.y); g.quadraticCurveTo(s.x, s.y, s.x, s.y - q * 2);
          g.fill();
        }
      } },
    ];
  },

  sky(p, r) {
    const ph = r() * 9, [sx, sy] = skySun(r());
    const clouds = scatter(r, 9, 60, 380, 0.6, 1.5);
    const trees = scatter(r, 34, 0, 1, 0.6, 1.3);
    return [
      { depth: 0.05, draw: (g) => bands(g, [p('haze-2'), p('haze-1'), p('haze'), p('haze+1'), p('haze+2')], -120, 700) },
      { depth: 0.09, draw: (g, t) => {
        g.fillStyle = p('sun');
        for (const [q, o] of [[170, 0.16], [118, 0.24]] as const) { g.globalAlpha = o; disc(g, sx, sy, q + 3 * Math.sin(t * 0.5 + q)); }
        g.globalAlpha = 1; disc(g, sx, sy, 72);
      } },
      { depth: 0.2, draw: (g, t) => { g.fillStyle = p('paper'); g.globalAlpha = 0.9; for (const c of clouds.slice(0, 5)) cloudShape(g, L + ((c.x - L + t * (3 + c.k * 4)) % SPAN), c.y, c.r); g.globalAlpha = 1; } },
      ...hills(p, trees, ph),
    ];
  },

  // Nothing hangs in this sky but stars, so a scene can put up a moon, or take one away.
  night(p, r) {
    const ph = r() * 9; r();
    const wisps = scatter(r, 9, 60, 380, 0.6, 1.5), trees = scatter(r, 34, 0, 1, 0.6, 1.3), stars = scatter(r, 260, TOP, 620, 1.6, 4.6);
    return [
      { depth: 0.05, draw: (g) => bands(g, [p('night-1'), p('night'), p('night+1'), p('dusk'), p('dusk+1')], -120, 700) },
      { depth: 0.08, draw: (g, t) => {
        for (const s of stars) { g.fillStyle = p(s.k > 0.8 ? 'sun+1' : 'paper'); g.globalAlpha = 0.5 + 0.35 * Math.sin(t * (0.6 + s.k) + s.k * 40); disc(g, s.x, s.y, s.r); }
        g.globalAlpha = 1;
      } },
      { depth: 0.2, draw: (g, t) => { g.fillStyle = p('dusk+1'); g.globalAlpha = 0.5; for (const c of wisps.slice(0, 5)) cloudShape(g, L + ((c.x - L + t * (4 + c.k * 6)) % SPAN), c.y + 60, c.r); g.globalAlpha = 1; } },
      ...hills(p, trees, ph),
    ];
  },

  shore(p, r) {
    const ph = r() * 9, crests = scatter(r, 30, 500, 730, 0.6, 1.6);
    return [
      { depth: 0.05, draw: (g) => bands(g, [p('haze-1'), p('haze'), p('haze+1'), p('haze+2')], -200, 470) },
      { depth: 0.16, draw: (g) => { g.fillStyle = p('far'); g.beginPath(); g.ellipse(1500, 478, 420, 62, 0, 0, TAU); g.fill(); } },
      { depth: 0.24, draw: (g) => { for (const [i, c] of ['cool-1', 'cool', 'cool+1'].entries()) { g.fillStyle = p(c); g.fillRect(L, 470 + i * 96, SPAN, BOTTOM); } } },
      { depth: 0.3, draw: (g, t) => {
        g.fillStyle = p('cool+3'); g.globalAlpha = 0.55;
        for (const c of crests) { const w = 46 * c.r * (0.8 + 0.2 * Math.sin(t * 0.7 + c.k * 20)); g.beginPath(); g.roundRect(c.x + 14 * Math.sin(t * 0.25 + c.k * 9) - w, c.y, w * 2, 5, 3); g.fill(); }
        g.globalAlpha = 1;
      } },
      { depth: 0.88, draw: (g, t) => { g.fillStyle = p('paper'); ridge(g, 762 + 5 * Math.sin(t * 0.6), 9, 210, ph + 2); g.fillStyle = p('sun+1'); ridge(g, 776, 9, 240, ph); } },
      { depth: 0.95, draw: (g) => { g.fillStyle = p('sun+2'); ridge(g, 804, 14, 330, ph + 4); } },
    ];
  },

  city(p, r) {
    const row = (n: number, lo: number, hi: number) => {
      const w = SPAN / n;
      return Array.from({ length: n }, (_, i) => ({ x: L + i * w, w: w * (0.72 + r() * 0.26), h: lo + r() * (hi - lo), k: r() }));
    };
    const a = row(30, 220, 500), b = row(24, 160, 420), c = row(16, 60, 220);
    const block = (g: Ctx, rows: typeof a, base: number, col: string, lit: string | null) => {
      for (const q of rows) {
        g.fillStyle = col; g.fillRect(q.x, base - q.h, q.w, BOTTOM);
        if (q.k > 0.7) g.fillRect(q.x + q.w * 0.46, base - q.h - 50, 6, 52);
        if (!lit) continue;
        g.fillStyle = lit;
        for (let y = base - q.h + 24, j = 0; y < base - 30; y += 34, j++)
          for (let x = q.x + 14, i = 0; x < q.x + q.w - 18; x += 26, i++)
            if ((q.k * 997 + i * 13.7 + j * 7.3) % 1 > 0.8) g.fillRect(x, y, 11, 16);
      }
    };
    return [
      { depth: 0.05, draw: (g) => bands(g, [p('night'), p('dusk'), p('dusk+1'), p('far'), p('haze')], -160, 760) },
      { depth: 0.09, draw: (g) => { g.fillStyle = p('sun'); g.globalAlpha = 0.22; disc(g, 1130, 470, 230); g.globalAlpha = 1; disc(g, 1130, 470, 150); } },
      { depth: 0.3, draw: (g) => block(g, a, 800, p('far-1'), null) },
      { depth: 0.5, draw: (g) => block(g, b, 820, p('mid-1'), p('mid+1')) },
      { depth: 0.74, draw: (g) => block(g, c, 830, p('near+1'), p('near+3')) },
      { depth: 0.95, draw: (g) => {
        g.fillStyle = p('near'); g.fillRect(L, 806, SPAN, BOTTOM);
        g.fillStyle = p('sun'); for (let x = L; x < R; x += 150) g.fillRect(x, 862, 78, 8);
      } },
    ];
  },

  ocean(p, r) {
    const bub = scatter(r, 60, 0, 1500, 3, 15), weed = scatter(r, 26, 0, 1, 0.6, 1.5), ph = r() * 9;
    const shoal = scatter(r, 40, 200, 560, 0.6, 1.2);
    return [
      { depth: 0.04, draw: (g) => bands(g, [p('haze'), p('cool'), p('cool-1'), p('dusk'), p('night+1'), p('night')], -140, 900) },
      { depth: 0.08, draw: (g, t) => {
        g.fillStyle = p('paper');
        for (let i = 0; i < 6; i++) {
          const x = L + 260 + i * 520 + 40 * Math.sin(t * 0.3 + i);
          g.globalAlpha = 0.07 + 0.03 * Math.sin(t * 0.8 + i * 2);
          g.beginPath(); g.moveTo(x, TOP); g.lineTo(x + 170, TOP); g.lineTo(x - 180, 900); g.lineTo(x - 520, 900); g.closePath(); g.fill();
        }
        g.globalAlpha = 1;
      } },
      { depth: 0.28, draw: (g, t) => {
        g.fillStyle = p('dusk');
        for (const f of shoal.slice(0, 14)) {
          const x = L + ((f.x - L + t * 18) % SPAN), y = f.y + 7 * Math.sin(t * 2 + f.k * 20);
          g.beginPath(); g.ellipse(x, y, 17 * f.r, 7 * f.r, 0, 0, TAU); g.moveTo(x - 13 * f.r, y); g.lineTo(x - 28 * f.r, y - 9 * f.r); g.lineTo(x - 28 * f.r, y + 9 * f.r); g.closePath(); g.fill();
        }
      } },
      { depth: 0.42, draw: (g) => { g.fillStyle = p('far-2'); ridge(g, 730, 80, 210, ph, 0.25); } },
      { depth: 0.6, draw: (g, t) => { g.fillStyle = p('haze+1'); for (const b of bub.slice(0, 20)) { const y = BOTTOM - ((b.y + t * (34 + b.k * 46)) % 1500); g.globalAlpha = 0.35; disc(g, b.x + 10 * Math.sin(t * 1.6 + b.k * 30), y, b.r); } g.globalAlpha = 1; } },
      { depth: 0.8, draw: (g, t) => {
        g.fillStyle = p('mid-2'); ridge(g, 800, 34, 280, ph + 2);
        for (const w of weed) {
          g.strokeStyle = p(w.k > 0.5 ? 'leaf-2' : 'leaf-1'); g.lineWidth = 15 * w.r; g.lineCap = 'round';
          g.beginPath(); g.moveTo(w.x, 860);
          for (let i = 1; i <= 7; i++) g.lineTo(w.x + Math.sin(t * 0.8 + i * 0.7 + w.k * 9) * i * 2.4, 860 - i * 30 * w.r);
          g.stroke();
        }
      } },
      { depth: 1, draw: (g) => { g.fillStyle = p('near'); ridge(g, 862, 20, 300, ph + 4); } },
    ];
  },

  underground(p, r) {
    const ph = r() * 9, stones = scatter(r, 90, 300, 1100, 6, 34), roots = scatter(r, 22, 0, 1, 0.5, 1.4);
    const sheet = ['mid', 'mid-1', 'near+2', 'near+1', 'near', 'near-1'];
    return [
      { depth: 0.1, draw: (g) => bands(g, [p('haze'), p('haze+1')], -100, 200) },
      { depth: 0.6, draw: (g) => sheet.forEach((c, i) => { g.fillStyle = p(c); ridge(g, 170 + i * 150, 26, 240 + i * 40, ph + i * 2.1); }) },
      { depth: 0.7, draw: (g) => {
        for (const s of stones) { g.fillStyle = p(s.k > 0.6 ? 'far' : s.k > 0.3 ? 'near+3' : 'mid-3'); g.globalAlpha = 0.55; g.beginPath(); g.ellipse(s.x, s.y, s.r * 1.3, s.r * 0.8, s.k * 3, 0, TAU); g.fill(); }
        g.globalAlpha = 1;
      } },
      { depth: 0.8, draw: (g, t) => {
        g.strokeStyle = p('near+1'); g.lineCap = 'round';
        for (const q of roots) { g.lineWidth = 10 * q.r; g.beginPath(); g.moveTo(q.x, 130); g.bezierCurveTo(q.x + 40, 220, q.x - 50, 270, q.x + 30 * Math.sin(q.k * 9 + t * 0.2), 200 + 200 * q.r); g.stroke(); }
        g.fillStyle = p('leaf-1'); g.fillRect(L, 118, SPAN, 34); g.fillStyle = p('leaf');
        for (let x = L; x < R; x += 26) { g.beginPath(); g.moveTo(x, 122); g.lineTo(x + 9, 92 + 9 * Math.sin(x)); g.lineTo(x + 20, 122); g.closePath(); g.fill(); }
      } },
    ];
  },

  cells(p, r) {
    const big = scatter(r, 12, TOP, BOTTOM, 150, 330), red = scatter(r, 40, -100, 1000, 0.5, 1.3), dust = scatter(r, 70, -100, 1000, 3, 9);
    return [
      { depth: 0.05, draw: (g, t) => {
        fill(g, p('dusk'));
        for (const b of big) { g.fillStyle = p(b.k > 0.5 ? 'mid-1' : 'dusk+1'); g.globalAlpha = 0.45; disc(g, b.x, b.y, b.r + 10 * Math.sin(t * 0.5 + b.k * 9)); }
        g.globalAlpha = 1;
      } },
      { depth: 0.3, draw: (g, t) => {
        for (const c of red.slice(0, 18)) {
          const x = L + ((c.x - L + t * (9 + c.k * 12)) % SPAN), y = c.y + 16 * Math.sin(t * 0.8 + c.k * 20);
          g.save(); g.translate(x, y); g.rotate(c.k * 6 + t * 0.25);
          g.fillStyle = p('mid'); g.beginPath(); g.ellipse(0, 0, 52 * c.r, 36 * c.r, 0, 0, TAU); g.fill();
          g.fillStyle = p('mid-1'); g.beginPath(); g.ellipse(4, 3, 27 * c.r, 17 * c.r, 0, 0, TAU); g.fill(); g.restore();
        }
      } },
      { depth: 0.62, draw: (g, t) => { g.fillStyle = p('far'); g.globalAlpha = 0.5; for (const d of dust.slice(0, 26)) disc(g, L + ((d.x - L + t * 26 * (0.4 + d.k)) % SPAN), d.y + 9 * Math.sin(t + d.k * 20), d.r); g.globalAlpha = 1; } },
      { depth: 1.05, draw: (g) => { g.fillStyle = p('near'); ridge(g, 880, 30, 200, 2); g.save(); g.translate(0, H); g.scale(1, -1); ridge(g, 884, 30, 230, 5); g.restore(); } },
    ];
  },

  forest(p, r) {
    const rows = [0.16, 0.34, 0.6].map((d, i) => ({ d, trunks: scatter(r, 40 - i * 11, 0, 1, 16 + i * 14, 30 + i * 30) }));
    const c = ['far', 'mid-1', 'near+1'];
    return [
      { depth: 0.04, draw: (g) => bands(g, [p('haze'), p('haze+1'), p('haze+2'), p('haze+1')], -200, 900) },
      ...rows.map(({ d, trunks }, i): Layer => ({ depth: d, draw: (g) => {
        g.fillStyle = p(c[i]);
        for (const q of trunks) { g.beginPath(); g.moveTo(q.x, TOP); g.lineTo(q.x + q.r, TOP); g.lineTo(q.x + q.r * 1.25, BOTTOM); g.lineTo(q.x - q.r * 0.25, BOTTOM); g.closePath(); g.fill(); }
        ridge(g, 700 + i * 50, 24, 260, i * 3 + 1);
        for (const q of trunks) disc(g, q.x + 10, -40 - i * 40 + q.k * 90, 110 + i * 34);
      } })),
      { depth: 0.95, draw: (g, t) => {
        g.fillStyle = p('near'); ridge(g, 836, 20, 240, 3);
        g.fillStyle = p('leaf-2');
        for (let x = L; x < R; x += 64) { const s = Math.sin(t * 0.9 + x) * 5; g.beginPath(); g.moveTo(x, 862); g.quadraticCurveTo(x + 6 + s, 812, x + 26 + s, 792); g.quadraticCurveTo(x + 24, 834, x + 22, 862); g.fill(); }
      } },
    ];
  },

  desert(p, r) {
    const ph = r() * 9;
    const mesas = Array.from({ length: 8 }, (_, i) => ({ x: L + (i + r() * 0.6) * (SPAN / 8), w: 150 + r() * 200, h: 130 + r() * 190 }));
    return [
      { depth: 0.04, draw: (g) => bands(g, [p('dusk'), p('hot-1'), p('hot'), p('far'), p('sun+1')], -260, 720) },
      { depth: 0.08, draw: (g) => { g.fillStyle = p('sun'); g.globalAlpha = 0.25; disc(g, 1080, 430, 230); g.globalAlpha = 1; g.fillStyle = p('sun+1'); disc(g, 1080, 430, 156); } },
      { depth: 0.28, draw: (g) => {
        for (const m of mesas) {
          g.fillStyle = p('mid-1'); g.beginPath(); g.moveTo(m.x - 40, 760); g.lineTo(m.x, 700 - m.h); g.lineTo(m.x + m.w, 700 - m.h); g.lineTo(m.x + m.w + 50, 760); g.closePath(); g.fill();
          g.fillStyle = p('mid-2'); g.beginPath(); g.moveTo(m.x + m.w * 0.62, 700 - m.h); g.lineTo(m.x + m.w, 700 - m.h); g.lineTo(m.x + m.w + 50, 760); g.lineTo(m.x + m.w * 0.7, 760); g.closePath(); g.fill();
        }
      } },
      { depth: 0.5, draw: (g) => { g.fillStyle = p('mid'); ridge(g, 726, 44, 330, ph); } },
      { depth: 0.75, draw: (g) => { g.fillStyle = p('mid-2'); ridge(g, 790, 34, 280, ph + 3); } },
      { depth: 1, draw: (g) => { g.fillStyle = p('near'); ridge(g, 850, 22, 250, ph + 6); } },
    ];
  },

  ice(p, r) {
    const ph = r() * 9, flakes = scatter(r, 110, 0, 1300, 2, 7);
    return [
      { depth: 0.04, draw: (g, t) => {
        bands(g, [p('night'), p('night+1'), p('dusk'), p('dusk+1'), p('haze')], -160, 720);
        for (const [i, c] of ['leaf', 'cool'].entries()) {
          g.fillStyle = p(c); g.globalAlpha = 0.3;
          g.beginPath();
          for (let x = L; x <= R; x += 30) g.lineTo(x, 130 + i * 90 + 50 * Math.sin(x / 190 + t * 0.35 + i * 2));
          for (let x = R; x >= L; x -= 30) g.lineTo(x, 230 + i * 90 + 64 * Math.sin(x / 230 + t * 0.28 + i));
          g.fill();
        }
        g.globalAlpha = 1;
      } },
      { depth: 0.28, draw: (g) => { g.fillStyle = p('far'); ridge(g, 610, 130, 170, ph, 0.9); } },
      { depth: 0.46, draw: (g) => { g.fillStyle = p('haze+2'); ridge(g, 710, 80, 130, ph + 2, 0.8); } },
      { depth: 0.8, draw: (g) => { g.fillStyle = p('paper'); ridge(g, 784, 24, 300, ph); g.fillStyle = p('haze+1'); ridge(g, 840, 18, 260, ph + 4); } },
      { depth: 1.2, draw: (g, t) => { g.fillStyle = p('paper'); g.globalAlpha = 0.8; for (const f of flakes.slice(0, 50)) disc(g, f.x + 30 * Math.sin(t * 0.7 + f.k * 20), -200 + ((f.y + t * (40 + f.k * 50)) % 1300), f.r); g.globalAlpha = 1; } },
    ];
  },

  room(p, r) {
    const books = Array.from({ length: 26 }, () => ({ w: 16 + r() * 18, h: 60 + r() * 44, k: r() }));
    const c = ['hot', 'sun', 'cool', 'leaf', 'far', 'paper'];
    return [
      { depth: 0.3, draw: (g) => {
        fill(g, p('dusk'));
        g.fillStyle = p('dusk-1'); for (let x = L; x < R; x += 120) g.fillRect(x, TOP, 60, SPAN);
        g.fillStyle = p('night'); g.fillRect(980, 110, 400, 330);
        g.fillStyle = p('haze'); g.fillRect(1000, 130, 360, 290);
        g.fillStyle = p('sun'); disc(g, 1230, 260, 60);
        g.fillStyle = p('far'); g.beginPath(); g.moveTo(1000, 420); g.quadraticCurveTo(1090, 300, 1190, 380); g.quadraticCurveTo(1270, 320, 1360, 400); g.lineTo(1360, 420); g.fill();
        g.fillStyle = p('night'); g.fillRect(1172, 130, 14, 290); g.fillRect(1000, 268, 360, 14);
      } },
      { depth: 0.46, draw: (g) => {
        for (const [row, y] of [250, 430].entries()) {
          let x = 150;
          for (const b of books.slice(row * 13, row * 13 + 13)) { g.fillStyle = p(c[Math.floor(b.k * 6)]); g.fillRect(x, y - b.h, b.w, b.h); g.fillStyle = p('ink'); g.globalAlpha = 0.18; g.fillRect(x + b.w * 0.6, y - b.h, b.w * 0.4, b.h); g.globalAlpha = 1; x += b.w + 4; }
          g.fillStyle = p('near+1'); g.fillRect(120, y, 460, 18);
        }
      } },
      { depth: 0.8, draw: (g) => { g.fillStyle = p('near+1'); g.fillRect(L, 760, SPAN, BOTTOM); g.fillStyle = p('near'); g.fillRect(L, 796, SPAN, BOTTOM); } },
    ];
  },

  plain(p, r) {
    const shapes = scatter(r, 14, -100, 1000, 50, 190);
    const a = r() * 6;
    return [
      { depth: 0.05, draw: (g) => {
        fill(g, p('dusk'));
        g.save(); g.translate(W / 2, H / 2); g.rotate(a); g.fillStyle = p('dusk-1'); g.fillRect(0, -1800, 2400, 3600); g.restore();
      } },
      { depth: 0.2, draw: (g, t) => {
        for (const s of shapes.slice(0, 7)) {
          g.save(); g.translate(s.x, s.y + 8 * Math.sin(t * 0.3 + s.k * 20)); g.rotate(s.k * 6);
          g.fillStyle = p(s.k > 0.66 ? 'dusk+1' : 'night+1'); g.globalAlpha = 0.6; g.beginPath();
          if (s.k > 0.5) g.arc(0, 0, s.r, 0, TAU); else g.roundRect(-s.r, -s.r * 0.6, s.r * 2, s.r * 1.2, 30);
          g.fill(); g.restore();
        }
        g.globalAlpha = 1;
      } },
      { depth: 0.9, draw: (g) => { g.fillStyle = p('night'); ridge(g, 852, 14, 420, a); } },
    ];
  },
};

const built = new Map<string, Layer[]>();
export function setLayers(kind: SetKind, seed: number, palette: Palette): Layer[] {
  const key = `${kind}|${seed}|${Object.values(palette).join()}`;
  let hit = built.get(key);
  if (!hit) {
    if (built.size > 80) built.clear();
    built.set(key, (hit = (BUILD[kind] ?? BUILD.plain)((v) => paint(palette, v), rng(seed + 1))));
  }
  return hit;
}
