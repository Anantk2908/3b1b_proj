import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Film } from '../engine/types.ts';
import { apiKey, cleanCrew, loadCrew, PRESETS, saveCrew, saveKey, type Crew } from './config.ts';
import { ApiError, checkKey, models } from './openrouter.ts';
import { addScene, askForChange, Conflict, create, dropScene, editFilm, editScene, isRunning, listen, readAloud, run, stop } from './pipeline.ts';
import { all, flushAll, folder, load, okId, remove } from './store.ts';

const send = (res: ServerResponse, status: number, body: unknown) => {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(s);
};
async function read(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new ApiError('Send JSON.', 415, true);
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) { if ((size += c.length) > 2_000_000) throw new ApiError('That is too large.', 413, true); parts.push(c); }
  try { const v: unknown = JSON.parse(Buffer.concat(parts).toString() || '{}'); return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}; } catch { throw new ApiError('That was not valid JSON.', 400, true); }
}

/**
 * This server can spend the owner's credit, so only pages it served may talk to it. The Host check stops
 * DNS rebinding, and the Origin check stops other sites posting to localhost.
 */
function allowed(req: IncomingMessage): boolean {
  const host = req.headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${host}`;
}

const shelfCard = (f: Film) => ({ id: f.id, title: f.title, topic: f.topic, stage: f.stage, createdAt: f.createdAt, count: f.scenes.length, palette: f.palette, rigs: f.rigs, poster: f.scenes.find((s) => s.actors.length) ?? null });
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const needKey = () => { if (!apiKey()) throw new ApiError('There is no OpenRouter key yet. Add one in Settings.', 401, true); };

/** Handles anything under /api. The path arrives without that prefix. */
export async function api(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (!allowed(req)) return send(res, 403, { error: 'This page is not allowed to use the studio.' });
    const url = new URL(req.url ?? '/', 'http://x'), [a, id = '', c = '', d = '', e = ''] = url.pathname.split('/').filter(Boolean);
    const at = `${req.method} ${a ?? ''}`;

    if (at === 'GET status') {
      const key = apiKey();
      if (!key) return send(res, 200, { key: 'none' });
      try { return send(res, 200, { key: 'ok', ...(await checkKey(key)) }); } catch (err) { return send(res, 200, { key: err instanceof ApiError && err.status === 401 ? 'bad' : 'unknown', message: (err as Error).message }); }
    }
    if (at === 'POST key') {
      const key = str((await read(req)).key, 300);
      if (!/^[\w-]{16,}$/.test(key)) throw new ApiError('That does not look like an OpenRouter key. They start with sk-or-.', 400, true);
      const info = await checkKey(key);
      saveKey(key);
      return send(res, 200, { key: 'ok', ...info });
    }
    if (at === 'GET models') { const m = await models(); return send(res, 200, { text: m.text, speech: m.speech }); }
    if (at === 'GET crew') return send(res, 200, { crew: loadCrew(), presets: PRESETS });
    if (at === 'PUT crew') { const crew = cleanCrew((await read(req)) as Partial<Crew>); saveCrew(crew); return send(res, 200, { crew }); }

    if (a !== 'films') return send(res, 404, { error: 'Nothing here.' });
    if (!id) {
      if (req.method === 'GET') return send(res, 200, { films: all().map(shelfCard) });
      if (req.method === 'POST') {
        const b = await read(req), topic = str(b.topic, 400);
        if (topic.length < 3) throw new ApiError('Give the crew a question to work on.', 400, true);
        needKey();
        const film = create(topic, { scenes: Math.round(Math.min(8, Math.max(2, Number(b.scenes) || 5))), research: b.research !== false, narrate: b.narrate !== false });
        void run(film.id);
        return send(res, 201, { film });
      }
    }
    if (!okId(id) || !load(id)) return send(res, 404, { error: 'That film is not here any more.' });

    if (req.method === 'GET' && c === 'events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' });
      const off = listen(id, (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`));
      const beat = setInterval(() => res.write(': here\n\n'), 20_000);
      req.on('close', () => { clearInterval(beat); off(); });
      return;
    }
    if (req.method === 'GET' && c === 'audio' && /^[a-f0-9]{12}\.(mp3|wav)$/.test(d)) {
      const file = join(folder(id), 'audio', d);
      let size: number;
      try { size = statSync(file).size; } catch { return send(res, 404, { error: 'That clip is missing.' }); }
      res.writeHead(200, { 'Content-Type': d.endsWith('wav') ? 'audio/wav' : 'audio/mpeg', 'Content-Length': size, 'Cache-Control': 'private, max-age=31536000, immutable' });
      createReadStream(file).on('error', () => res.destroy()).pipe(res);
      return;
    }
    if (!c) {
      if (req.method === 'GET') return send(res, 200, { film: load(id)!.film });
      if (req.method === 'PATCH') return send(res, 200, { film: editFilm(id, await read(req)) });
      if (req.method === 'DELETE') { stop(id); remove(id); return send(res, 200, { ok: true }); }
    }
    if (req.method === 'POST' && c === 'stop') { stop(id); return send(res, 202, { ok: true }); }
    if (req.method === 'POST' && c === 'resume') { needKey(); if (!isRunning(id)) void run(id); return send(res, 202, { ok: true }); }
    if (req.method === 'POST' && c === 'narrate') {
      const b = await read(req), pick = cleanCrew({ narrator: str(b.model, 120), voice: str(b.voice, 80) });
      needKey(); load(id)!.film.options.narrate = true;
      await readAloud(id, b.model && b.voice ? { model: pick.narrator, voice: pick.voice } : undefined);
      return send(res, 200, { ok: true });
    }
    if (c === 'scenes') {
      if (req.method === 'POST' && !d) {
        const b = await read(req), ask = str(b.ask, 600);
        if (!ask) throw new ApiError('Say what the new scene should show.', 400, true);
        needKey();
        return send(res, 200, await addScene(id, ask, Number(b.after) || 0));
      }
      if (req.method === 'PUT' && d) { const scene = editScene(id, d, await read(req)); return scene ? send(res, 200, { scene }) : send(res, 404, { error: 'That scene is gone.' }); }
      if (req.method === 'DELETE' && d) return dropScene(id, d) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'That scene is gone.' });
      if (req.method === 'POST' && e === 'revise') {
        const ask = str((await read(req)).ask, 600);
        if (!ask) throw new ApiError('Say what to change.', 400, true);
        needKey();
        const out = await askForChange(id, d, ask);
        return out ? send(res, 200, out) : send(res, 404, { error: 'That scene is gone.' });
      }
    }
    return send(res, 404, { error: 'Nothing here.' });
  } catch (err) {
    if (res.headersSent) return void res.destroy();
    if (err instanceof Conflict) return send(res, 409, { error: err.message });
    if (err instanceof ApiError) return send(res, err.status >= 400 && err.status < 600 ? err.status : 502, { error: err.message });
    console.error(err);
    send(res, 500, { error: 'The studio hit a problem. The terminal has the details.' });
  }
}
process.once('exit', flushAll);
