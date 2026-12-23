import { drawFilm } from '../engine/draw.ts';
import type { Ctx } from '../engine/sets.ts';
import { filmLength } from '../engine/time.ts';
import { W, type Film } from '../engine/types.ts';
import { clip, cues } from './player.ts';

/** Steps the same drawing code through every frame and encodes it here in the browser. Nothing is uploaded. */
export async function exportFilm(film: Film, o: { height: 720 | 1080; fps: 30 | 60; signal: AbortSignal; onProgress: (k: number) => void }): Promise<Blob> {
  const { AudioBufferSource, BufferTarget, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_HIGH } = await import('mediabunny');
  await document.fonts.ready;
  const height = o.height, width = (height * 16) / 9, length = filmLength(film);
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height });
  if (!videoCodec) throw new Error('This browser cannot encode video. Chrome and Edge can.');

  const canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d', { alpha: false }) as unknown as Ctx;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: videoCodec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: o.fps });

  let sound: InstanceType<typeof AudioBufferSource> | null = null, mixed: AudioBuffer | null = null;
  const list = cues(film);
  if (list.length) {
    const codec = await getFirstEncodableAudioCodec(['aac', 'opus', 'mp3'], { numberOfChannels: 2, sampleRate: 48000 });
    if (!codec) throw new Error('This browser cannot encode sound. Chrome and Edge can.');
    const mix = new OfflineAudioContext(2, Math.ceil(length * 48000), 48000);
    for (const q of list) {
      const buffer = await clip(mix, q.url);
      if (!buffer) throw new Error('A narration clip is missing. Press "Read it aloud" to record it again.');
      const n = mix.createBufferSource(); n.buffer = buffer; n.connect(mix.destination); n.start(q.at);
    }
    mixed = await mix.startRendering();
    sound = new AudioBufferSource({ codec, bitrate: QUALITY_HIGH });
    output.addAudioTrack(sound);
  }

  try {
    await output.start();
    if (sound && mixed) { await sound.add(mixed); sound.close(); }
    const frames = Math.ceil(length * o.fps);
    for (let i = 0; i < frames; i++) {
      o.signal.throwIfAborted();
      g.setTransform(width / W, 0, 0, width / W, 0, 0); g.globalAlpha = 1;
      drawFilm(g, film, i / o.fps);
      await video.add(i / o.fps, 1 / o.fps);
      if (i % 6 === 0) { o.onProgress(i / frames); await new Promise((r) => setTimeout(r)); } // let the page breathe
    }
    video.close();
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => {}); throw e; }
  return new Blob([output.target.buffer!], { type: 'video/mp4' });
}
