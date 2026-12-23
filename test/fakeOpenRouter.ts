import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Speaks OpenRouter's documented wire format with canned answers, so the crew can be tested without a key or a bill. */
export type Trouble = (role: string, call: number) => 'credit' | 'midstream' | 'schema' | 'busy' | 'junk' | 'length' | 'queue' | undefined;
export type Seen = { role: string; model: string; strict: boolean; images: number; search: boolean; auth: string; room?: number; voice?: string; directions?: string };

const roleOf = (s: string) => (/You are the (researcher|writer|art director|illustrator|animator|critic|editor)/.exec(s)?.[1] ?? '?').replace('art ', '');

const cue = { beat: 0, at: 0.1 };
const actor = (id: string, art: string, x: number, extra: object = {}) => ({
  id, art, text: '', x, y: 560, size: 380, rot: 0, depth: 1, flip: false, tint: '', idle: 'float', enter: { ...cue, how: 'pop' }, exit: { beat: -1, at: 0, how: 'none' },
  moves: [], copies: { n: 1, w: 0, h: 0 }, from: 0, to: 0, ...extra,
});
const staging = (fixed: boolean) => ({
  actors: [actor('main', 'octopus', 560), actor('pal', 'critter', fixed ? 1080 : 1690, { enter: { beat: 1, at: 0.2, how: 'rise' } }), actor('ghost', 'not-a-real-prop', 300), actor('words', 'label', 800, { text: 'three hearts', y: 180, size: 90 })],
  camera: [{ beat: 0, at: 0, dur: 0.05, x: 800, y: 450, zoom: 1.3 }, { beat: 0, at: 0.1, dur: 3, x: 800, y: 450, zoom: 1 }],
});
const OCTOPUS = 'Here you go:\n```svg\n<svg viewBox="0 0 200 200" onload="alert(1)"><script>alert(2)</script><g id="legs" data-motion="flap" data-pivot="100,120"><path fill="hot-1" d="M40 120Q30 180 60 190L80 130Z"/><path fill="hot-1" d="M160 120Q170 180 140 190L120 130Z"/></g><circle cx="100" cy="80" r="64" fill="hot"/><circle cx="80" cy="80" r="7" fill="ink"/><circle cx="120" cy="80" r="7" fill="ink"/><image href="https://evil.example/x.png"/></svg>\n```';

/** 60 silent MPEG-1 Layer III frames: a real, decodable clip of about 1.57 seconds. */
const MP3 = Buffer.concat(Array.from({ length: 60 }, () => { const f = Buffer.alloc(417); f.set([0xff, 0xfb, 0x90, 0x00]); return f; }));

/** One and a half silent seconds, 24 kHz mono. */
const WAV = (() => { const n = 72_000, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24_000, 24); b.writeUInt32LE(48_000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
/** Like the real two kinds: one bills by the second, only makes wav and takes direction. The other bills by the character. */
const SPEECH = [
  { id: 'google/gemini-3.8-flash-tts', name: 'By the second', pricing: { prompt: '0', completion: '0.000009' }, supported_voices: ['Sulafat'] },
  { id: 'hexgrad/kokoro-82m', name: 'By the character', pricing: { prompt: '0.000002', completion: '0' }, supported_voices: ['bm_george'] },
].map((m) => ({ ...m, created: 1, architecture: { input_modalities: ['text'], output_modalities: ['speech'] } }));

export async function fakeOpenRouter(trouble: Trouble = () => undefined) {
  const seen: Seen[] = [], calls = new Map<string, number>();
  let live = 0, peak = 0;
  const json = (res: ServerResponse, status: number, body: unknown) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));

  const server = createServer(async (req: IncomingMessage, res) => {
    const url = req.url ?? '', auth = req.headers.authorization ?? '';
    if (url.startsWith('/models')) {
      if (url.includes('speech')) return json(res, 200, { data: SPEECH });
      return json(res, 200, { data: [{ id: '~anthropic/claude-sonnet-latest', name: 'Stub', created: 1, pricing: { prompt: '0.000002', completion: '0.00001' }, supported_parameters: ['structured_outputs', 'reasoning'], supported_voices: null, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] }, top_provider: { max_completion_tokens: 64000 } }] });
    }
    if (url === '/audio/speech/models') return json(res, 200, { data: [{ id: SPEECH[0].id, output_modalities: [{ supported_parameters: { response_format: { values: ['pcm', 'wav'] }, instructions: {} } }] }] });
    if (auth !== 'Bearer sk-or-test-key-0123456789') return json(res, 401, { error: { code: 401, message: 'No auth credentials found' } });
    if (url === '/key') return json(res, 200, { data: { limit_remaining: 4.2, usage: 0.8 } });

    let raw = '';
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    if (url === '/audio/speech') { seen.push({ role: 'narrator', model: body.model, strict: false, images: 0, search: false, auth, voice: body.voice, directions: body.instructions });
      const n = (calls.get('narrator') ?? 0) + 1; calls.set('narrator', n);
      if (trouble('narrator', n) === 'credit') return json(res, 402, { error: { code: 402, message: 'Insufficient credits' } });
      if (body.model === SPEECH[0].id && body.response_format !== 'wav') return json(res, 400, { error: { code: 400, message: 'Only pcm and wav' } });
      return void res.writeHead(200, { 'Content-Type': 'audio/mpeg' }).end(body.response_format === 'wav' ? WAV : MP3); }

    const role = roleOf(body.messages[0].content), n = (calls.get(role) ?? 0) + 1;
    calls.set(role, n);
    const parts = body.messages.flatMap((m: { content: unknown }) => (Array.isArray(m.content) ? m.content : []));
    seen.push({ role, model: body.model, strict: !!body.response_format, images: parts.filter((p: { type: string }) => p.type === 'image_url').length, search: !!body.tools, auth, room: body.max_tokens });
    const bad = trouble(role, n);
    if (bad === 'credit') return json(res, 402, { error: { code: 402, message: 'Insufficient credits' } });
    if (bad === 'queue') return res.setHeader('Retry-After', '0'), json(res, 402, { error: { code: 402, message: 'This request would exceed your available credits given your current in-flight requests.', metadata: { reason: 'in_flight_budget_exhausted', limit_source: 'openrouter_in_flight_budget' } } });
    if (bad === 'busy') return res.setHeader('Retry-After', '0'), json(res, 429, { error: { code: 429, message: 'Rate limited' } });
    if (bad === 'schema' && body.response_format) return json(res, 400, { error: { code: 400, message: 'Schema not supported' } });

    const fixing = body.messages.length > 2 && role === 'animator';
    const wants = Number(/narration for (\d+) scenes/.exec(body.messages[0].content)?.[1] ?? 2), told = Math.max(2, (JSON.stringify(body.messages).match(/Scene \d+: /g) ?? []).length), upTo = (k: number) => Array.from({ length: k }, (_, i) => i + 1);
    const answers: Record<string, unknown> = {
      researcher: 'An octopus has three hearts. https://example.org/octopus',
      writer: { title: 'Three hearts', facts: [{ claim: 'Three hearts', source: 'Example', url: 'https://example.org/octopus' }, { claim: 'Made up', source: 'Nowhere', url: 'https://nowhere.example/lie' }], scenes: upTo(wants).map((k) => ({ title: `Part ${k}`, intent: 'An octopus says hello', lines: ['An octopus has three hearts.', 'Two of them only serve the gills.'] })) },
      director: { palette: 'reef', look: 'Calm.', scenes: upTo(told).map((k) => ({ set: 'ocean', seed: k, transition: 'iris', note: 'Show the octopus' })), props: [{ id: 'octopus', name: 'Octopus', brief: 'Round head, waving arms' }] },
      illustrator: OCTOPUS, animator: staging(fixing), critic: { verdict: 'good', fixes: [] },
      editor: { reply: 'Made it bigger.', title: 'Part 1', set: 'ocean', lines: ['An octopus has three hearts.', 'Two of them only serve the gills.'], staging: { ...staging(true), actors: [actor('main', 'octopus', 800, { size: 600 })] } },
    };
    const text = bad === 'junk' ? 'I would rather not.' : typeof answers[role] === 'string' ? (answers[role] as string) : JSON.stringify(answers[role]);

    peak = Math.max(peak, ++live);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(': OPENROUTER PROCESSING\n\n');
    const step = Math.ceil(text.length / 4);
    for (let i = 0; i < text.length; i += step) {
      if (bad === 'midstream' && i > 0) { res.end(`data: ${JSON.stringify({ error: { code: 502, message: 'Provider disconnected', metadata: { error_type: 'provider_unavailable' } }, choices: [{ delta: { content: '' }, finish_reason: 'error' }] })}\n\n`); live--; return; }
      const chunk = `data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(i, i + step), ...(role === 'researcher' && i === 0 ? { annotations: [{ type: 'url_citation', url_citation: { url: 'https://example.org/octopus', title: 'Octopus facts' } }] } : {}) } }] })}\n\n`;
      // Split mid-line on purpose: network chunks do not respect line breaks.
      res.write(chunk.slice(0, 20)); await new Promise((r) => setTimeout(r, 2)); res.write(chunk.slice(20));
    }
    res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: bad === 'length' ? 'length' : 'stop' }], usage: { cost: 0.01 } })}\n\ndata: [DONE]\n\n`);
    live--;
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, peak: () => peak, setTrouble: (t: Trouble) => { trouble = t; calls.clear(); seen.length = 0; }, close: () => server.close() };
}
