import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { drawRig, findRig } from '../engine/draw.ts';
import type { Palette } from '../engine/types.ts';
import { READERS, readerOf, type Reader, type Voice } from '../engine/voices.ts';
import { useCanvas } from '../hooks/useCanvas.ts';
import { useFeel } from '../hooks/useFeel.tsx';

/** Plays one recording at a time and reports how loud it is right now, so a face can move with it. */
function useSample() {
  const [on, setOn] = useState<string | null>(null), gear = useRef<{ ctx: AudioContext; ear: AnalyserNode; tag: HTMLAudioElement } | null>(null), wave = useRef(new Uint8Array(512));
  useEffect(() => () => { gear.current?.tag.pause(); void gear.current?.ctx.close(); gear.current = null; }, []);
  const play = useCallback((r: Reader) => {
    if (!gear.current) {
      const ctx = new AudioContext(), ear = ctx.createAnalyser(), tag = new Audio();
      ear.fftSize = 512; ctx.createMediaElementSource(tag).connect(ear); ear.connect(ctx.destination);
      tag.onended = () => setOn(null);
      gear.current = { ctx, ear, tag };
    }
    const { ctx, tag } = gear.current;
    void ctx.resume(); tag.src = `/voices/${r.sample}`; setOn(r.id); tag.play().catch(() => setOn((now) => (now === r.id ? null : now)));
  }, []);
  const hush = useCallback(() => { gear.current?.tag.pause(); setOn(null); }, []);
  const loud = useCallback(() => {
    if (!gear.current) return 0;
    gear.current.ear.getByteTimeDomainData(wave.current);
    let sum = 0; for (const v of wave.current) sum += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / wave.current.length) * 5);
  }, []);
  return { on, play, hush, loud };
}

/** A narrator. While they speak, they stretch with their own voice. */
function Singer({ reader, palette, speaking, loud }: { reader: Reader; palette: Palette; speaking: boolean; loud: () => number }) {
  const { still } = useFeel(), v = useRef(0), open = useRef(0);
  const ref = useCanvas((g, { w, h }, t, dt) => {
    const goal = speaking && !still ? loud() : 0;
    v.current += ((goal - open.current) * 420 - v.current * 22) * Math.min(dt, 0.03); open.current += v.current * Math.min(dt, 0.03);
    const k = open.current;
    g.save(); g.translate(w / 2, h * 0.97); g.rotate(speaking && !still ? Math.sin(t * 2.4) * 0.05 : 0); g.scale(1 - k * 0.14, 1 + k * 0.3); g.translate(0, -h * 0.35);
    drawRig(g, findRig(null, 'critter')!, palette, h * 0.7, speaking && !still ? t : 1, reader.tint);
    g.restore();
  }, speaking && !still, [palette, speaking]);
  return <canvas ref={ref} aria-hidden style={{ width: 66, height: 74, display: 'block' }} />;
}

/** Press a narrator to hear them and pick them. */
export function Casting({ chosen, onChoose, palette, price }: { chosen: Voice | null; onChoose: (r: Reader) => void; palette: Palette; price?: (v: Voice) => string | null }) {
  const { still } = useFeel(), { on, play, hush, loud } = useSample(), mine = chosen && readerOf(chosen);
  return (
    <div className="cast" role="group" aria-label="Narrators">
      {READERS.map((r, i) => (
        <motion.button key={r.id} type="button" className="reader" aria-pressed={mine?.id === r.id} initial={still ? false : { opacity: 0, y: 34, rotate: i % 2 ? 4 : -4 }} animate={{ opacity: 1, y: 0, rotate: 0, transition: { delay: i * 0.045 } }}
          whileHover={still ? undefined : { scale: 1.025 }} whileTap={still ? undefined : { scale: 0.96 }} onClick={() => { if (on === r.id) hush(); else { play(r); onChoose(r); } }}>
          <Singer reader={r} palette={palette} speaking={on === r.id} loud={loud} />
          <b>{r.name}</b><span>{r.about}</span><small>{on === r.id ? 'Speaking' : price?.(r) ?? '\u00a0'}</small>
        </motion.button>
      ))}
    </div>
  );
}
