import { useCallback, useEffect, useRef, useState } from 'react';
import type { Film, Palette, Rig, Role, Scene } from '../engine/types.ts';

export type Job = { id: string; role: Role; label: string; tail: string };
export type Card = { id: string; title: string; topic: string; stage: Film['stage']; createdAt: string; count: number; palette: Palette; rigs: Rig[]; poster: Scene | null };
export type KeyState = { key: 'none' | 'ok' | 'bad' | 'unknown'; left?: number | null; used?: number; message?: string };
export type Crew = Record<Role, string> & { voice: string };
export type Preset = { name: string; about: string; crew: Crew };
export type TextModel = { id: string; name: string; created: number; prompt: number; completion: number; json: boolean; vision: boolean };
export type SpeechModel = { id: string; name: string; price: number; out: number; voices: string[] };

export class Refusal extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Refusal('The studio is not answering. Is "npm run dev" still running?', 0); }
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Refusal(data.error ?? 'That did not work.', r.status);
  return data;
}

export const api = {
  status: () => call<KeyState>('GET', '/status'),
  saveKey: (key: string) => call<KeyState>('POST', '/key', { key }),
  models: () => call<{ text: TextModel[]; speech: SpeechModel[] }>('GET', '/models'),
  crew: () => call<{ crew: Crew; presets: Record<string, Preset> }>('GET', '/crew'),
  saveCrew: (crew: Crew) => call<{ crew: Crew }>('PUT', '/crew', crew),
  films: () => call<{ films: Card[] }>('GET', '/films'),
  make: (topic: string, o: Film['options']) => call<{ film: Film }>('POST', '/films', { topic, ...o }),
  remove: (id: string) => call('DELETE', `/films/${id}`),
};

/**
 * One film, kept live. Edits show at once and are checked with the server afterwards. If the server says
 * no, only that edit is taken back, whatever else has changed in the meantime.
 */
type Edit = { key: number; apply: (f: Film) => Film };
export function useFilm(id: string, fixed?: Film) {
  const [truth, setTruth] = useState<Film | null>(fixed ?? null);
  const [edits, setEdits] = useState<Edit[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [lost, setLost] = useState<string | null>(null);
  const n = useRef(0);

  useEffect(() => {
    if (fixed) return;
    let gone = false, source: EventSource | null = null;
    setTruth(null); setLost(null);
    call<{ film: Film }>('GET', `/films/${id}`).then(({ film }) => {
      if (gone) return;
      setTruth(film);
      source = new EventSource(`/api/films/${id}/events`);
      source.onmessage = (e) => {
        const msg = JSON.parse(e.data as string) as { type: 'film'; film: Film } | { type: 'jobs'; jobs: Job[] };
        if (msg.type === 'film') setTruth(msg.film); else setJobs(msg.jobs);
      };
    }, (e: Error) => { if (!gone) setLost(e.message); });
    return () => { gone = true; source?.close(); };
  }, [id, fixed]);

  const edit = useCallback(async <T,>(apply: Edit['apply'], save: () => Promise<T>): Promise<T> => {
    const key = ++n.current;
    setEdits((q) => [...q, { key, apply }]);
    try {
      const out = await save();
      // Settle into the truth in the same render that drops the edit, so nothing flickers back.
      setTruth((f) => f && apply(f));
      return out;
    } finally { setEdits((q) => q.filter((x) => x.key !== key)); }
  }, []);

  const film = truth && edits.reduce((f, e) => e.apply(f), truth);
  return { film, jobs, lost, edit };
}
export const withScene = (sceneId: string, change: (s: Scene) => Scene) => (f: Film): Film => ({ ...f, scenes: f.scenes.map((s) => (s.id === sceneId ? change(s) : s)) });
