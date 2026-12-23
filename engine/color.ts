import { TOKENS, type Palette, type Token } from './types.ts';

export const PALETTES: Record<string, Palette> = {
  picturebook: {
    name: 'Picture book',
    night: '#0f3240', dusk: '#1b5566', haze: '#8fc7c0', far: '#f0a68c', mid: '#ec6a4c', near: '#5d2a4c',
    sun: '#f5b83d', hot: '#ec5a3c', cool: '#4db6c4', leaf: '#7fb069', paper: '#f2f6ee', ink: '#0b2029',
  },
  deepfield: {
    name: 'Deep field',
    night: '#14163a', dusk: '#2b2c6b', haze: '#6f7fd0', far: '#474a9c', mid: '#31327a', near: '#0e0f2b',
    sun: '#ffc857', hot: '#ff6f59', cool: '#5ad1e6', leaf: '#5fd3a2', paper: '#f1f3ff', ink: '#0a0b22',
  },
  ember: {
    name: 'Ember',
    night: '#2b1020', dusk: '#7a1f35', haze: '#f7a35c', far: '#c93f3a', mid: '#8a2440', near: '#24101f',
    sun: '#ffd166', hot: '#ff5a36', cool: '#3fa7b5', leaf: '#a7b84b', paper: '#fff2df', ink: '#1a0a14',
  },
  reef: {
    name: 'Reef',
    night: '#06283d', dusk: '#0a5a78', haze: '#6fd0cf', far: '#168aa0', mid: '#0c6177', near: '#052234',
    sun: '#ffd15c', hot: '#ff7a59', cool: '#7be0e0', leaf: '#59c08a', paper: '#effbf7', ink: '#04182a',
  },
  meadow: {
    name: 'Meadow',
    night: '#12403d', dusk: '#3d8f86', haze: '#cdeac0', far: '#8fcf8a', mid: '#4ea36b', near: '#1c5b4a',
    sun: '#ffcf4a', hot: '#f0634a', cool: '#4aa9d8', leaf: '#86c95a', paper: '#fbfff1', ink: '#0c2b2a',
  },
  petri: {
    name: 'Petri dish',
    night: '#3a0f3d', dusk: '#84265f', haze: '#f4a3b5', far: '#c94f7c', mid: '#93306a', near: '#2c0b30',
    sun: '#ffd36b', hot: '#ff6b6b', cool: '#4fc4cf', leaf: '#9bd770', paper: '#fff1f4', ink: '#210821',
  },
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

type RGB = [number, number, number];
function rgb(hex: string): RGB {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
}
export function mix(a: string, b: string, k: number): string {
  const A = rgb(a), B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

const PAINT = /^([a-z]+)([+-]\d)?$/i;
export function isPaint(v: string): boolean {
  if (isHex(v)) return true;
  const m = PAINT.exec(v);
  return !!m && (TOKENS as readonly string[]).includes(m[1]);
}

/** Shade by leaning toward a neighbour in the palette. Leaning on black turns yellow to mud. */
const SHADE: Partial<Record<Token, Token>> = { sun: 'hot', hot: 'near', far: 'near', mid: 'near', cool: 'night', leaf: 'night', haze: 'dusk', paper: 'haze', dusk: 'night' };
const LIGHT: Partial<Record<Token, Token>> = { night: 'haze', dusk: 'haze', near: 'far', mid: 'far' };

const cache = new WeakMap<Palette, Map<string, string>>();

/** "hot-2" is hot, two steps toward ink. "hot+1" is one step toward paper. */
export function paint(p: Palette, v: string | undefined, fallback: Token = 'ink'): string {
  if (!v) return p[fallback];
  let seen = cache.get(p);
  if (!seen) cache.set(p, (seen = new Map()));
  const hit = seen.get(v);
  if (hit) return hit;
  let out = p[fallback];
  if (isHex(v)) out = v;
  else {
    const m = PAINT.exec(v);
    const base = m && p[m[1] as Token];
    if (base) {
      const step = m[2] ? Number(m[2]) : 0;
      const token = m[1] as Token;
      const toward = step > 0 ? p[LIGHT[token] ?? 'paper'] : p[SHADE[token] ?? 'ink'];
      const k = Math.min(0.9, Math.abs(step) * (token === 'sun' && step < 0 ? 0.24 : 0.19));
      out = step === 0 ? base : mix(base, toward, k);
    }
  }
  seen.set(v, out);
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** Whichever of ink or paper reads better on this colour. */
export const inkOn = (p: Palette, bg: string): string =>
  contrast(bg, p.paper) >= contrast(bg, p.ink) ? p.paper : p.ink;
