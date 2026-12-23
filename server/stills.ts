import { createCanvas, GlobalFonts, Path2D as NodePath2D } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { drawScene, usePath2D } from '../engine/draw.ts';
import type { Ctx } from '../engine/sets.ts';
import { beatStart } from '../engine/time.ts';
import { H, W, type Film, type Scene } from '../engine/types.ts';

usePath2D(NodePath2D as unknown as new (d: string) => Path2D);
GlobalFonts.registerFromPath(
  fileURLToPath(new URL('../node_modules/@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2', import.meta.url)),
  'Gabarito Variable',
);

export function surface(width: number, height: number) {
  const canvas = createCanvas(width, height);
  return { canvas, g: canvas.getContext('2d') as unknown as Ctx };
}

/** One frame per beat, late enough in the beat that its arrivals have landed. This is what the critic looks at. */
export async function stills(film: Pick<Film, 'rigs' | 'palette'>, scene: Scene, width = 768, max = 4): Promise<Buffer[]> {
  const beats = scene.beats.map((_, i) => i);
  const picked = beats.length <= max ? beats : beats.filter((_, i) => Math.floor((i * max) / beats.length) !== Math.floor(((i - 1) * max) / beats.length));
  const out: Buffer[] = [];
  for (const i of picked) {
    const { canvas, g } = surface(width, Math.round((width * H) / W));
    g.scale(width / W, width / W);
    drawScene(g, film, scene, beatStart(scene, i) + scene.beats[i].sec * 0.9);
    out.push(await canvas.encode('jpeg', 82));
  }
  return out;
}
