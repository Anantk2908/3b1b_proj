import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Film } from '../engine/types.ts';
import { DATA } from './config.ts';
import type { Citation } from './openrouter.ts';

/** One folder per film: film.json and its narration. Plain files, so a film can be copied, backed up or read by hand. */
export type Record_ = { film: Film; notes?: { notes: string; citations: Citation[] }; directed?: boolean };

const HOME = join(DATA, 'films');
export const okId = (id: string) => /^[a-z0-9]{10,40}$/.test(id);
export const folder = (id: string) => join(HOME, id);

const open = new Map<string, Record_>();
const due = new Map<string, NodeJS.Timeout>();

export function load(id: string): Record_ | undefined {
  if (!okId(id)) return undefined;
  const hit = open.get(id);
  if (hit) return hit;
  try {
    const rec = JSON.parse(readFileSync(join(folder(id), 'film.json'), 'utf8')) as Record_;
    // Nothing can be working in a process that has only just opened the file.
    if (rec.film.stage === 'working') rec.film.stage = 'stopped';
    for (const s of rec.film.scenes) if (s.stage !== 'ready' && s.stage !== 'failed') s.stage = s.actors.length ? 'ready' : 'waiting';
    for (const p of rec.film.props) if (p.status === 'drawing') p.status = 'waiting';
    open.set(id, rec);
    return rec;
  } catch { return undefined; }
}
export function all(): Film[] {
  if (!existsSync(HOME)) return [];
  return readdirSync(HOME).map((id) => load(id)?.film).filter((f): f is Film => !!f).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export function add(rec: Record_) { open.set(rec.film.id, rec); mkdirSync(join(folder(rec.film.id), 'audio'), { recursive: true }); flush(rec.film.id); }
function flush(id: string) {
  clearTimeout(due.get(id)); due.delete(id);
  const rec = open.get(id);
  if (!rec) return;
  const at = join(folder(id), 'film.json');
  writeFileSync(at + '.tmp', JSON.stringify(rec));
  renameSync(at + '.tmp', at);
}
export function save(id: string) { if (!due.has(id)) due.set(id, setTimeout(() => flush(id), 200)); }
export function flushAll() { for (const id of [...due.keys()]) flush(id); }
export function remove(id: string) {
  if (!okId(id)) return;
  clearTimeout(due.get(id)); due.delete(id); open.delete(id);
  rmSync(folder(id), { recursive: true, force: true });
}
