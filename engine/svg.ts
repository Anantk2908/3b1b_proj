import { isPaint } from './color.ts';
import { PART_MOTIONS, type Matrix, type Part, type PartMotion, type Rig, type Shape } from './types.ts';

/**
 * Turns a small, safe subset of SVG into a rig. Model-drawn art only ever becomes path data and
 * palette colours here: no markup from a model reaches the page, and nothing in it can run.
 */

type Node = { tag: string; attr: Record<string, string>; kids: Node[] };

const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function tree(src: string): Node | null {
  const root: Node = { tag: '#', attr: {}, kids: [] };
  const stack = [root];
  for (const m of src.matchAll(TAG)) {
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const at = stack.findLastIndex((n) => n.tag === tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const attr: Record<string, string> = {};
    for (const a of m[3].matchAll(ATTR)) attr[a[1].toLowerCase()] = a[2] ?? a[3] ?? '';
    for (const rule of (attr.style ?? '').split(';')) {
      const [k, v] = rule.split(':');
      if (k && v) attr[k.trim().toLowerCase()] = v.trim();
    }
    const node: Node = { tag, attr, kids: [] };
    stack[stack.length - 1].kids.push(node);
    if (!m[4]) stack.push(node);
  }
  const find = (n: Node): Node | null => n.tag === 'svg' ? n : n.kids.map(find).find(Boolean) ?? null;
  return find(root);
}

const num = (v: string | undefined, d = 0) => { const n = parseFloat(v ?? ''); return Number.isFinite(n) ? n : d; };
const nums = (v = '') => (v.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
const r2 = (n: number) => Math.round(n * 100) / 100;

const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const ID: Matrix = [1, 0, 0, 1, 0, 0];

function transform(v = ''): Matrix {
  let out = ID;
  for (const [, fn, args] of v.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = nums(args);
    const rad = ((a[0] ?? 0) * Math.PI) / 180;
    if (fn === 'translate') out = mul(out, [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]);
    else if (fn === 'scale') out = mul(out, [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]);
    else if (fn === 'rotate') {
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
      out = mul(out, [1, 0, 0, 1, cx, cy]);
      out = mul(out, [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0]);
      out = mul(out, [1, 0, 0, 1, -cx, -cy]);
    } else if (fn === 'skewX') out = mul(out, [1, 0, Math.tan(rad), 1, 0, 0]);
    else if (fn === 'skewY') out = mul(out, [1, Math.tan(rad), 0, 1, 0, 0]);
    else if (fn === 'matrix' && a.length === 6) out = mul(out, a as Matrix);
  }
  return out;
}

const oval = (cx: number, cy: number, rx: number, ry: number) =>
  `M${r2(cx - rx)} ${r2(cy)}A${r2(rx)} ${r2(ry)} 0 1 0 ${r2(cx + rx)} ${r2(cy)}A${r2(rx)} ${r2(ry)} 0 1 0 ${r2(cx - rx)} ${r2(cy)}Z`;

function outline(n: Node): string | null {
  const a = n.attr;
  switch (n.tag) {
    case 'path': return /^[\sMmLlHhVvCcSsQqTtAaZz0-9eE.,+-]+$/.test(a.d ?? '') ? a.d : null;
    case 'circle': return oval(num(a.cx), num(a.cy), num(a.r), num(a.r));
    case 'ellipse': return oval(num(a.cx), num(a.cy), num(a.rx), num(a.ry));
    case 'line': return `M${num(a.x1)} ${num(a.y1)}L${num(a.x2)} ${num(a.y2)}`;
    case 'polyline':
    case 'polygon': {
      const p = nums(a.points);
      if (p.length < 4) return null;
      let d = `M${p[0]} ${p[1]}`;
      for (let i = 2; i + 1 < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
      return n.tag === 'polygon' ? d + 'Z' : d;
    }
    case 'rect': {
      const [x, y, w, h] = [num(a.x), num(a.y), num(a.width), num(a.height)];
      const r = Math.min(num(a.rx, num(a.ry)), w / 2, h / 2);
      if (r <= 0) return `M${x} ${y}h${w}v${h}h${-w}Z`;
      return `M${r2(x + r)} ${y}h${r2(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${r2(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${r2(-(w - 2 * r))}a${r} ${r} 0 0 1 ${-r} ${-r}v${r2(-(h - 2 * r))}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
    }
    default: return null;
  }
}

/** Models like to paint a dark card behind a prop, which then stands on the stage as a box. Only that card is dropped. */
export function withoutBackdrop(rig: Rig): Rig {
  const first = rig.parts[0]?.shapes[0], card = `M0 0h${rig.w}v${rig.h}h${-rig.w}Z`;
  if (!first || first.d.replace(/^M0,?\s?0H/, 'M0 0h') !== card || (first.m && first.m.some((v, i) => v !== ID[i])) || !/^(night|dusk|haze)/.test(first.fill ?? '')) return rig;
  const parts = rig.parts.map((p, i) => (i ? p : { ...p, shapes: p.shapes.slice(1) })).filter((p) => p.shapes.length);
  return parts.length ? { ...rig, parts } : rig;
}

type Style = { fill: string; stroke: string; sw: number; o: number };

export function parseRig(src: string, id: string, name: string): Rig | null {
  const svg = tree(src);
  if (!svg) return null;
  const vb = nums(svg.attr.viewbox);
  const [vx, vy, w, h] = vb.length === 4 ? vb : [0, 0, num(svg.attr.width, 200), num(svg.attr.height, 200)];
  if (!(w > 0 && h > 0)) return null;

  // A gradient becomes its first stop: the house style is flat colour.
  const flat = new Map<string, string>();
  const scan = (n: Node) => {
    if (n.tag.endsWith('gradient') && n.attr.id) flat.set(n.attr.id, n.kids[0]?.attr['stop-color'] ?? 'mid');
    n.kids.forEach(scan);
  };
  scan(svg);
  const colour = (v: string | undefined, d: string): string => {
    if (!v || v === 'inherit' || v === 'currentColor') return d;
    if (v === 'none' || v === 'transparent') return 'none';
    const url = /url\(\s*['"]?#([\w-]+)/.exec(v);
    const c = (url ? flat.get(url[1]) ?? 'mid' : v).trim();
    if (c === 'white') return 'paper';
    if (c === 'black') return 'ink';
    return isPaint(c) ? c : d === 'none' ? 'ink' : d;
  };

  const parts: Part[] = [];
  const base: Matrix = [1, 0, 0, 1, -vx, -vy];
  let total = 0;

  const walk = (n: Node, m: Matrix, s: Style, into: Shape[]) => {
    const mm = n.attr.transform ? mul(m, transform(n.attr.transform)) : m;
    const st: Style = {
      fill: colour(n.attr.fill, s.fill),
      stroke: colour(n.attr.stroke, s.stroke),
      sw: num(n.attr['stroke-width'], s.sw),
      o: s.o * num(n.attr.opacity, 1),
    };
    const d = outline(n);
    if (d && total < 600) {
      const shape: Shape = { d };
      if (mm.some((v, i) => v !== ID[i])) shape.m = mm.map((v) => Math.round(v * 1e4) / 1e4) as Matrix;
      const open = n.tag === 'line' || n.tag === 'polyline';
      if (st.fill !== 'none' && !open) shape.fill = st.fill;
      if (st.stroke !== 'none' && st.sw > 0) { shape.stroke = st.stroke; shape.sw = st.sw; }
      const o = st.o * num(n.attr['fill-opacity'], 1);
      if (o < 1) shape.o = r2(o);
      if (n.attr['fill-rule'] === 'evenodd') shape.evenodd = true;
      if (shape.fill || shape.stroke) { into.push(shape); total++; }
    }
    if (n.tag === 'g' || n.tag === 'svg') for (const k of n.kids) walk(k, mm, st, into);
  };

  const plain: Style = { fill: 'ink', stroke: 'none', sw: 1, o: 1 };
  const rootStyle: Style = { ...plain, fill: colour(svg.attr.fill, 'ink') };
  for (const kid of svg.kids) {
    const shapes: Shape[] = [];
    walk(kid, base, rootStyle, shapes);
    if (!shapes.length) continue;
    const isPart = kid.tag === 'g' && !!(kid.attr.id || kid.attr['data-motion']);
    const motion = kid.attr['data-motion'] as PartMotion;
    const last = parts[parts.length - 1];
    if (!isPart && last?.id === 'base') { last.shapes.push(...shapes); continue; }
    const p = nums(kid.attr['data-pivot']);
    parts.push({
      id: isPart ? kid.attr.id || `part${parts.length}` : 'base',
      motion: PART_MOTIONS.includes(motion) ? motion : 'still',
      pivot: p.length === 2 ? [p[0] - vx, p[1] - vy] : [w / 2, h / 2],
      shapes,
    });
  }
  return parts.length ? withoutBackdrop({ id, name, w, h, parts }) : null;
}
