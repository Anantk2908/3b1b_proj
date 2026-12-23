import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Film, Scene } from '../engine/types.ts';
import { fakeOpenRouter } from './fakeOpenRouter.ts';

const KEY = 'sk-or-test-key-0123456789';
const home = mkdtempSync(join(tmpdir(), 'diorama-'));
const fake = await fakeOpenRouter();
// Set before the server modules load, so nothing here touches the real key, data or network.
Object.assign(process.env, { DIORAMA_ROOT: home, DIORAMA_DATA: join(home, 'data'), OPENROUTER_BASE_URL: fake.url });
delete process.env.OPENROUTER_API_KEY;
const { api } = await import('../server/api.ts');

const server = createServer((q, r) => { q.url = q.url!.replace(/^\/api/, ''); void api(q, r); });
let base = '';
before(async () => { await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.closeAllConnections(); server.close(); fake.close(); setTimeout(() => rmSync(home, { recursive: true, force: true }), 300).unref(); });

const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as any };
};
async function settle(id: string): Promise<Film> {
  for (let i = 0; i < 400; i++) { const f = (await call('GET', `/films/${id}`)).body.film as Film; if (f.stage !== 'working') return f; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error('The film never finished');
}
const start = async (over: object = {}) => { const r = await call('POST', '/films', { topic: 'Why do octopuses have three hearts?', scenes: 2, ...over }); assert.equal(r.status, 201); return r.body.film.id as string; };

test('no key: starting a film explains itself, and a bad key is refused', async () => {
  assert.equal((await call('GET', '/status')).body.key, 'none');
  const r = await call('POST', '/films', { topic: 'Why is the sky blue?' });
  assert.equal(r.status, 401);
  assert.match(r.body.error, /Settings/);
  assert.equal((await call('POST', '/key', { key: 'sk-or-wrong-key-9999999999' })).status, 401);
  assert.equal(existsSync(join(home, '.env.local')), false, 'a rejected key is not written down');
});

test('saving a key keeps the rest of .env.local and never echoes the key', async () => {
  writeFileSync(join(home, '.env.local'), 'OTHER=1\n');
  const r = await call('POST', '/key', { key: KEY });
  assert.equal(r.status, 200);
  assert.ok(!JSON.stringify(r.body).includes(KEY));
  assert.equal(readFileSync(join(home, '.env.local'), 'utf8'), `OTHER=1\nOPENROUTER_API_KEY=${KEY}\n`);
  assert.ok(!JSON.stringify((await call('GET', '/status')).body).includes(KEY));
});

test('other sites cannot use the studio', async () => {
  assert.equal((await call('POST', '/films', { topic: 'spend money' }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('GET', '/films', undefined, { Origin: 'null' })).status, 403);
});

test('the crew makes a film', async () => {
  fake.setTrouble(() => undefined);
  const film = await settle(await start());
  assert.equal(film.stage, 'ready', film.error);
  assert.equal(film.title, 'Three hearts');
  assert.equal(film.palette.name, 'Reef');
  assert.deepEqual(film.facts.map((f) => f.url), ['https://example.org/octopus'], 'a source nobody visited is dropped');

  const rig = film.rigs[0], art = JSON.stringify(rig);
  assert.equal(rig.id, 'octopus');
  assert.equal(rig.parts[0].motion, 'flap');
  assert.ok(!/script|alert|evil|href/.test(art), 'only shapes survive');

  for (const s of film.scenes) {
    assert.equal(s.stage, 'ready');
    assert.deepEqual(s.actors.map((a) => a.id), ['main', 'pal', 'words'], 'an actor with no artwork is dropped');
    assert.equal(s.actors[1].x, 1080, 'an actor out of shot was caught by the checker and fixed by the animator');
    for (const b of s.beats) { assert.match(b.audio ?? '', /^[a-f0-9]{12}\.wav$/); assert.ok(Math.abs(b.sec - (1.5 + 0.28)) < 0.01, `beat length follows the clip, got ${b.sec}`); }
  }
  const roles = fake.seen.map((s) => s.role), count = (r: string) => roles.filter((x) => x === r).length;
  assert.deepEqual(['researcher', 'writer', 'director', 'illustrator', 'animator', 'critic', 'narrator'].map(count), [1, 1, 1, 1, 4, 2, 4]);
  assert.ok(fake.seen.find((s) => s.role === 'researcher')!.search);
  assert.equal(fake.seen.find((s) => s.role === 'critic')!.images, 2, 'the critic sees a frame per beat');
  assert.ok(Math.abs(Object.values(film.spend).reduce((a, b) => a + b, 0) - (0.1 + (4 * 1.5 * 25 * 9) / 1e6)) < 1e-9, 'ten model calls at 1 cent and six spoken seconds are all on the bill');
  const clip = await fetch(`${base}/films/${film.id}/audio/${film.scenes[0].beats[0].audio}`);
  assert.equal(clip.headers.get('content-type'), 'audio/wav');
  assert.ok(fake.seen.filter((s) => s.role === 'narrator').every((s) => s.voice === 'Sulafat' && /warm/i.test(s.directions!)), 'a narrator who takes direction is told how to read');
});

test('a film can be read again in another voice, all or nothing, and keeps that voice', async () => {
  fake.setTrouble(() => undefined);
  const id = await start({ research: false }), before = await settle(id), clips = (f: Film) => f.scenes.flatMap((s) => s.beats.map((b) => b.audio)), film = async () => (await call('GET', `/films/${id}`)).body.film as Film;
  assert.equal(before.voice?.voice, 'Sulafat');
  const other = { model: 'hexgrad/kokoro-82m', voice: 'bm_george' };

  fake.setTrouble((role, n) => (role === 'narrator' && n === 3 ? 'credit' : undefined));
  const failed = await call('POST', `/films/${id}/narrate`, other);
  assert.equal(failed.status, 402);
  assert.deepEqual([clips(await film()), (await film()).voice], [clips(before), before.voice], 'a reading that stops halfway changes nothing');

  fake.setTrouble(() => undefined);
  assert.equal((await call('POST', `/films/${id}/narrate`, other)).status, 200);
  const after = await film();
  assert.deepEqual(after.voice, other);
  assert.ok(clips(after).every((c, i) => c!.endsWith('.mp3') && c !== clips(before)[i]));
  assert.ok(fake.seen.every((s) => s.role !== 'narrator' || s.directions === undefined), 'no direction for a voice that would trip over it');

  const s = after.scenes[0];
  await call('PUT', `/films/${id}/scenes/${s.id}`, { beats: s.beats.map((b, i) => ({ id: b.id, say: i ? b.say : 'A new first line.' })) });
  for (let i = 0; i < 80 && !(await film()).scenes[0].beats[0].audio; i++) await new Promise((r) => setTimeout(r, 25));
  assert.match((await film()).scenes[0].beats[0].audio!, /\.mp3$/, 'a changed line comes back in the voice of the film, not the one new films use');
});

test('it rides out a dropped stream, a rate limit and a refused schema', async () => {
  fake.setTrouble((role, n) => (role === 'writer' && n === 1 ? 'midstream' : role === 'director' && n === 1 ? 'busy' : role === 'animator' && n <= 2 ? 'schema' : undefined));
  const film = await settle(await start({ research: false, narrate: false }));
  assert.equal(film.stage, 'ready', film.error);
  assert.equal(fake.seen.some((s) => s.role === 'researcher' || s.role === 'narrator'), false, 'switched-off agents are not called');
  assert.ok(fake.seen.some((s) => s.role === 'animator' && !s.strict), 'the schema was asked for in words instead');
});

test('out of credit: stops at once, keeps the work, carries on without repeating it', async () => {
  fake.setTrouble((role) => (role === 'animator' ? 'credit' : undefined));
  const id = await start({ narrate: false }), film = await settle(id);
  assert.equal(film.stage, 'failed');
  assert.match(film.error!, /out of credit/);
  assert.ok(fake.seen.filter((s) => s.role === 'animator').length <= 2, 'no hammering');
  assert.equal(film.scenes.length, 2);
  fake.setTrouble(() => undefined);
  await call('POST', `/films/${id}/resume`, {});
  assert.equal((await settle(id)).stage, 'ready');
  assert.deepEqual([...new Set(fake.seen.map((s) => s.role))].sort(), ['animator', 'critic'], 'finished work is not paid for twice');
});

test('a prop that cannot be drawn does not sink the film', async () => {
  fake.setTrouble((role) => (role === 'illustrator' ? 'junk' : undefined));
  const film = await settle(await start({ research: false, narrate: false }));
  assert.equal(film.stage, 'ready', film.error);
  assert.equal(film.props[0].status, 'failed');
  assert.deepEqual(film.scenes[0].actors.map((a) => a.id), ['pal', 'words']);
});

test('edits: by hand, by request, undone by failure', async () => {
  fake.setTrouble(() => undefined);
  const id = await start({ research: false, narrate: false }), film = await settle(id), s = film.scenes[0], at = `/films/${id}/scenes/${s.id}`;

  const moved = await call('PUT', at, { actors: s.actors.map((a) => (a.id === 'main' ? { ...a, x: 300, size: 1e9, art: 'octopus' } : a)) });
  const main = (moved.body.scene as Scene).actors[0];
  assert.equal(main.x, 300);
  assert.equal(main.size, 2400, 'silly numbers are clamped');

  const asked = await call('POST', `${at}/revise`, { ask: 'Make the octopus bigger' });
  assert.equal(asked.body.reply, 'Made it bigger.');
  assert.equal(asked.body.scene.actors[0].size, 600);

  fake.setTrouble((role) => (role === 'editor' ? 'credit' : undefined));
  const before = (await call('GET', `/films/${id}`)).body.film;
  assert.equal((await call('POST', `${at}/revise`, { ask: 'Again' })).status, 402);
  assert.equal((await call('POST', `/films/${id}/scenes`, { ask: 'A squid', after: 1 })).status, 402);
  const now = (await call('GET', `/films/${id}`)).body.film;
  assert.deepEqual(now.scenes, before.scenes, 'a failed change leaves the scenes exactly as they were');

  const order = [film.scenes[1].id, film.scenes[0].id];
  assert.deepEqual((await call('PATCH', `/films/${id}`, { order })).body.film.scenes.map((x: Scene) => x.id), order);
  assert.equal((await call('PATCH', `/films/${id}`, { order: [order[0]] })).body.film.scenes.length, 2, 'a short list cannot lose a scene');
  assert.equal((await call('DELETE', at)).status, 200);
});

test('paths cannot climb out of the films folder', async () => {
  for (const p of ['/films/..%2f..%2fx', '/films/....', '/films/abcdefabcdef0000/audio/..%2ffilm.json']) assert.equal((await call('GET', p)).status, 404);
});

test('the longest film gets through a bad day', async () => {
  fake.setTrouble((role, n) => (role === 'writer' && n === 1 ? 'length' : role === 'animator' && n % 5 === 0 ? 'midstream' : role === 'critic' && n % 4 === 0 ? 'busy' : role === 'animator' && n === 2 ? 'length' : undefined));
  const film = await settle(await start({ scenes: 8 }));
  assert.equal(film.stage, 'ready', film.error);
  assert.equal(film.scenes.length, 8);
  assert.ok(film.scenes.every((s) => s.stage === 'ready' && s.actors.length && s.beats.every((b) => b.audio)));
  assert.equal(new Set(film.scenes.map((s) => s.id)).size, 8);
  const writer = fake.seen.filter((s) => s.role === 'writer').map((s) => s.room!);
  assert.deepEqual(writer, [writer[0], writer[0] * 2], 'cut off once, then given twice the room');
});

test('an answer that never fits is not paid for over and over', async () => {
  fake.setTrouble((role) => (role === 'writer' ? 'length' : undefined));
  const film = await settle(await start({ research: false, narrate: false }));
  assert.equal(film.stage, 'failed');
  assert.match(film.error!, /ran out of room/);
  assert.equal(fake.seen.length, 2);
});

test('too much work at once is a queue, not an empty purse', async () => {
  // More refusals in a row than an ordinary failure is allowed.
  fake.setTrouble((role, n) => ((role === 'illustrator' && n <= 6) || (role === 'animator' && n <= 6) ? 'queue' : undefined));
  const film = await settle(await start({ research: false, narrate: false }));
  assert.equal(film.error, undefined);
  assert.equal(film.stage, 'ready');
  assert.ok(film.props.every((p) => p.status === 'done'));
});
