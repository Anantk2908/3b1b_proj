import { READERS } from '../engine/voices.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROLES, type Role } from '../engine/types.ts';

export const ROOT = process.env.DIORAMA_ROOT ?? process.cwd();
export const DATA = process.env.DIORAMA_DATA ?? join(ROOT, 'data');
export const OPENROUTER = process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1';
const ENV_FILE = join(ROOT, '.env.local');

/* ---------- the key: read on the server, never sent to the browser ---------- */

const readEnv = (file = ENV_FILE) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
/** .env.local wins (the site writes there), then .env, then the shell. Read each time, so editing the file just works. */
export function apiKey(): string {
  for (const file of [ENV_FILE, join(ROOT, '.env')]) {
    const found = /^\s*(?:export\s+)?OPENROUTER_API_KEY\s*=\s*["']?([^"'\r\n#]+)/m.exec(readEnv(file))?.[1].trim();
    if (found) return found;
  }
  return (process.env.OPENROUTER_API_KEY ?? '').trim();
}
export function saveKey(key: string) {
  const env = readEnv(), line = `OPENROUTER_API_KEY=${key}`;
  const next = /^\s*OPENROUTER_API_KEY\s*=.*$/m.test(env) ? env.replace(/^\s*OPENROUTER_API_KEY\s*=.*$/m, () => line) : `${env}${env && !env.endsWith('\n') ? '\n' : ''}${line}\n`;
  writeFileSync(ENV_FILE, next, { mode: 0o600 });
}

/* ---------- the crew: one model per job ---------- */

export type Effort = 'low' | 'medium' | 'high';
export type Crew = Record<Role, string> & { voice: string };

export const EFFORT: Record<Role, Effort> = {
  researcher: 'low', writer: 'medium', director: 'medium', illustrator: 'medium',
  animator: 'medium', critic: 'low', editor: 'low', narrator: 'low',
};

// "~vendor/name-latest" ids are OpenRouter's own aliases, so the crew moves up when a new version ships.
const [OPUS, SONNET, HAIKU] = ['~anthropic/claude-opus-latest', '~anthropic/claude-sonnet-latest', '~anthropic/claude-haiku-latest'];
const VOICE = { narrator: READERS[0].model, voice: READERS[0].voice };

export const PRESETS: Record<string, { name: string; about: string; crew: Crew }> = {
  thrifty: {
    name: 'Thrifty', about: 'Small model throughout. Good for trying ideas.',
    crew: { researcher: HAIKU, writer: HAIKU, director: HAIKU, illustrator: HAIKU, animator: HAIKU, critic: HAIKU, editor: HAIKU, ...VOICE },
  },
  steady: {
    name: 'Steady', about: 'Strong where it shows, lighter where it does not.',
    crew: { researcher: HAIKU, writer: SONNET, director: SONNET, illustrator: SONNET, animator: SONNET, critic: HAIKU, editor: SONNET, ...VOICE },
  },
  sharp: {
    name: 'Sharp', about: 'The strongest model on writing and drawing.',
    crew: { researcher: SONNET, writer: OPUS, director: OPUS, illustrator: OPUS, animator: OPUS, critic: SONNET, editor: SONNET, ...VOICE },
  },
};

const CREW_FILE = join(DATA, 'crew.json');
export function loadCrew(): Crew {
  const base = PRESETS.thrifty.crew;
  try {
    const saved = JSON.parse(readFileSync(CREW_FILE, 'utf8')) as Partial<Crew>;
    return cleanCrew({ ...base, ...saved });
  } catch { return { ...base }; }
}
export function cleanCrew(v: Partial<Crew>): Crew {
  const out = { ...PRESETS.thrifty.crew };
  const ok = (s: unknown): s is string => typeof s === 'string' && /^[~\w][\w./:~-]{1,120}$/.test(s);
  for (const r of ROLES) if (ok(v[r])) out[r] = v[r];
  if (typeof v.voice === 'string' && /^[\w .:-]{1,80}$/.test(v.voice)) out.voice = v.voice;
  return out;
}
export function saveCrew(c: Crew) { mkdirSync(DATA, { recursive: true }); writeFileSync(CREW_FILE, JSON.stringify(c, null, 2)); }
