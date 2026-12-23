import { DELIVERY } from '../engine/voices.ts';
import { apiKey, OPENROUTER, type Effort } from './config.ts';

export type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export type Message = { role: 'system' | 'user' | 'assistant'; content: string | Part[] };
export type Schema = { name: string; schema: Record<string, unknown> };
export type Citation = { url: string; title: string };

export type ModelInfo = {
  id: string; name: string; created: number; prompt: number; completion: number;
  json: boolean; reasoning: boolean; vision: boolean; maxOut: number | null;
};

/** `fatal` means trying again will not help until the person does something. */
export class ApiError extends Error {
  status: number; fatal: boolean; retryAfter: number | undefined;
  constructor(message: string, status: number, fatal: boolean, retryAfter?: number) { super(message); this.name = 'ApiError'; this.status = status; this.fatal = fatal; this.retryAfter = retryAfter; }
}

type ErrorBody = { error?: { code?: number | string; message?: string; metadata?: { error_type?: string; limit_source?: string; reason?: string } } };
/**
 * OpenRouter also refuses with 402 when the work already in flight, counted at its longest possible length, comes to
 * too much for the balance. That is a queue, not an empty purse: wait for the others to finish and ask again.
 */
class Crowded extends ApiError {}
function explain(status: number, body: ErrorBody | null, model: string, retryAfter?: number): ApiError {
  const said = body?.error?.message?.slice(0, 300) ?? '';
  switch (status) {
    case 401: return new ApiError('OpenRouter did not accept the key. Paste a working one in Settings.', 401, true);
    case 402: {
      const { limit_source: source, reason } = body?.error?.metadata ?? {};
      if (source === 'openrouter_in_flight_budget') return new Crowded('OpenRouter only allows so much work at once on this balance. Give it a minute, then press Carry on.', 429, false, retryAfter);
      if (source === 'openrouter_key_limit') return new ApiError('The OpenRouter key has hit its spending limit. Raise the limit, then press Carry on.', 402, true);
      if (reason === 'weight_exceeds_budget') return new ApiError(`${model} costs too much per request for the balance left. Pick a cheaper model for this job, or top up, then press Carry on.`, 402, true);
      return new ApiError(`The OpenRouter account is out of credit. Top up, then press Carry on.${said ? ` OpenRouter said: ${said}` : ''}`, 402, true);
    }
    case 403: return new ApiError(`OpenRouter refused this request. ${said}`.trim(), 403, true);
    case 404: return new ApiError(`${model} is not available right now. Pick another model for this job. ${said}`.trim(), 404, true);
    case 429: return new ApiError(`${model} is rate limited. Wait a minute, or pick another model.`, 429, false, retryAfter);
    default: return new ApiError(said || `OpenRouter answered with ${status}.`, status, status < 500 && status !== 408);
  }
}

const headers = () => {
  const key = apiKey();
  if (!key) throw new ApiError('There is no OpenRouter key yet. Add one in Settings.', 401, true);
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
};
const bodyOf = async (r: Response): Promise<ErrorBody | null> => { try { return (await r.json()) as ErrorBody; } catch { return null; } };
const waitSeconds = (r: Response) => { const said = r.headers.get('retry-after'), n = Number(said); return said !== null && Number.isFinite(n) ? Math.min(30, Math.max(0, n)) : undefined; };
/** The answer hit its length limit. Asking again the same way would only pay for the same thing twice. */
class OutOfRoom extends ApiError {}

function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((ok, no) => {
    const id = setTimeout(done, ms);
    function done() { signal?.removeEventListener('abort', stop); ok(); }
    function stop() { clearTimeout(id); no(signal!.reason); }
    if (signal?.aborted) return stop();
    signal?.addEventListener('abort', stop, { once: true });
  });
}
const QUEUE_MS = 10 * 60_000;
/** Slows down for rate limits and flaky providers. Never repeats a request that cannot succeed. */
async function patiently<T>(run: () => Promise<T>, signal?: AbortSignal, onQueue?: () => void, tries = 4): Promise<T> {
  let queued = 0;
  for (let n = 1; ; n++) {
    try { return await run(); } catch (e) {
      if (signal?.aborted) throw signal.reason;
      // Waiting for a turn is free and does not use up a try, but it does not go on for ever.
      if (e instanceof Crowded && (queued ||= Date.now()) > Date.now() - QUEUE_MS) {
        onQueue?.(); n--;
        await pause((e.retryAfter ?? 5) * 1000 + Math.random() * 1000, signal);
        continue;
      }
      if ((e instanceof ApiError && e.fatal) || n >= tries) throw e;
      // A rate limit without a time on it still means slow down, not try again in a blink.
      const asked = e instanceof ApiError ? (e.retryAfter ?? (e.status === 429 ? 4 * n : 0)) * 1000 : 0;
      await pause(Math.max(asked, 700 * 2 ** (n - 1) * (0.8 + Math.random() * 0.4)), signal);
    }
  }
}

/* ---------- models ---------- */

type RawModel = {
  id: string; name: string; created: number; pricing: { prompt: string; completion: string }; supported_parameters?: string[]; supported_voices?: string[] | null;
  architecture: { input_modalities: string[]; output_modalities: string[] }; top_provider?: { max_completion_tokens: number | null };
};
let shelf: { at: number; text: ModelInfo[]; speech: SpeechInfo[] } | null = null;
/** `price` is per million characters in, `out` per million audio tokens back. Most models charge for one or the other. */
export type SpeechInfo = { id: string; name: string; price: number; out: number; voices: string[]; format: 'mp3' | 'wav'; directions: boolean };

export async function models() {
  if (shelf && Date.now() - shelf.at < 30 * 60_000) return shelf;
  const get = async (q: string) => {
    const r = await fetch(`${OPENROUTER}/models${q}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw explain(r.status, await bodyOf(r), 'The model list');
    return ((await r.json()) as { data: RawModel[] }).data;
  };
  // What each voice model accepts lives in a list of its own. Without it, assume mp3 and no direction.
  type Accepts = { id: string; output_modalities?: { supported_parameters?: { response_format?: { values?: string[] }; instructions?: object } }[] };
  const accepts = fetch(`${OPENROUTER}/audio/speech/models`, { signal: AbortSignal.timeout(15_000) }).then(async (r) => (r.ok ? ((await r.json()) as { data: Accepts[] }).data : []), () => []).catch(() => []);
  const [text, speech, abilities] = await Promise.all([get(''), get('?output_modalities=speech'), accepts]);
  const can = (id: string) => {
    const p = abilities.find((a) => a.id === id)?.output_modalities?.[0]?.supported_parameters, kinds = p?.response_format?.values;
    return { format: kinds && !kinds.includes('mp3') ? (kinds.includes('wav') ? 'wav' as const : null) : 'mp3' as const, directions: !!p?.instructions };
  };
  const price = (v: string) => Math.max(0, Number(v) * 1e6 || 0);
  shelf = {
    at: Date.now(),
    text: text.filter((m) => m.architecture.output_modalities.join() === 'text' && !/:(batch|tee)$/.test(m.id)).map((m) => ({
      id: m.id, name: m.name, created: m.created, prompt: price(m.pricing.prompt), completion: price(m.pricing.completion),
      json: !!m.supported_parameters?.includes('structured_outputs'), reasoning: !!m.supported_parameters?.includes('reasoning'),
      vision: m.architecture.input_modalities.includes('image'), maxOut: m.top_provider?.max_completion_tokens ?? null,
    })),
    speech: speech.flatMap((m) => {
      const { format, directions } = can(m.id);
      return m.supported_voices?.length && format ? [{ id: m.id, name: m.name, price: price(m.pricing.prompt), out: price(m.pricing.completion), voices: m.supported_voices, format, directions }] : [];
    }),
  };
  return shelf;
}
export const modelInfo = async (id: string) => (await models().catch(() => null))?.text.find((m) => m.id === id);

export async function checkKey(key: string): Promise<{ left: number | null; used: number }> {
  const r = await fetch(`${OPENROUTER}/key`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw explain(r.status, await bodyOf(r), 'The key check');
  const { data } = (await r.json()) as { data: { limit_remaining: number | null; usage: number } };
  return { left: data.limit_remaining, used: data.usage };
}

/* ---------- chat ---------- */

export type ChatRequest = {
  model: string; messages: Message[]; effort: Effort; maxTokens: number; schema?: Schema; search?: boolean;
  signal?: AbortSignal; onText?: (soFar: string) => void; onCost?: (usd: number) => void;
};
type Chunk = ErrorBody & {
  choices?: { delta?: { content?: string | null; annotations?: { type: string; url_citation?: { url: string; title?: string } }[] }; finish_reason?: string | null; error?: ErrorBody['error'] }[];
  usage?: { cost?: number };
};

export async function chat(q: ChatRequest): Promise<{ text: string; citations: Citation[] }> {
  const info = await modelInfo(q.model);
  let strict = !!q.schema && (info ? info.json : true), roomy = false;
  return patiently(async () => {
    try { return await once(roomy ? { ...q, maxTokens: q.maxTokens * 2 } : q, strict, info); } catch (e) {
      // One more go with twice the room. If that is not enough either, stop paying for it.
      if (e instanceof OutOfRoom && !roomy) { roomy = true; return once({ ...q, maxTokens: q.maxTokens * 2 }, strict, info); }
      // Some providers reject a schema they claim to support. Ask in words instead.
      if (strict && e instanceof ApiError && (e.status === 400 || e.status === 404 || e.status === 422)) { strict = false; return once(q, false, info); }
      throw e;
    }
  }, q.signal, () => q.onText?.('waiting for a turn'));
}

async function once(q: ChatRequest, strict: boolean, info?: ModelInfo) {
  const messages = [...q.messages];
  if (q.schema && !strict) messages.push({ role: 'user', content: `Answer with one JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(q.schema.schema)}` });
  // A provider that goes quiet for this long is not coming back.
  const quiet = new AbortController();
  let timer = setTimeout(() => quiet.abort(), 120_000);
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => quiet.abort(), 120_000); };
  try {
    const r = await fetch(`${OPENROUTER}/chat/completions`, {
      method: 'POST', headers: headers(), signal: q.signal ? AbortSignal.any([q.signal, quiet.signal]) : quiet.signal,
      body: JSON.stringify({
        model: q.model, messages, stream: true, max_tokens: info?.maxOut ? Math.min(q.maxTokens, info.maxOut) : q.maxTokens,
        ...(info?.reasoning === false ? {} : { reasoning: { effort: q.effort } }),
        ...(strict ? { response_format: { type: 'json_schema', json_schema: { name: q.schema!.name, strict: true, schema: q.schema!.schema } }, provider: { require_parameters: true } } : {}),
        ...(q.search ? { tools: [{ type: 'openrouter:web_search', parameters: { max_results: 5, max_total_results: 15 } }] } : {}),
      }),
    });
    if (!r.ok) throw explain(r.status, await bodyOf(r), q.model, waitSeconds(r));
    if (!r.body) throw new ApiError('OpenRouter sent an empty reply.', 502, false);

    let text = '', tail = '', finish = '', spent = 0;
    const citations: Citation[] = [], decode = new TextDecoder();
    const take = (line: string) => {
      if (!line.startsWith('data:')) return; // blank lines and ": OPENROUTER PROCESSING" keep-alives
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') return;
      let c: Chunk;
      try { c = JSON.parse(data) as Chunk; } catch { return; }
      if (c.usage?.cost) spent = c.usage.cost;
      const choice = c.choices?.[0], err = c.error ?? choice?.error;
      if (err) { if (spent) q.onCost?.(spent); throw explain(Number(err.code) || 502, { error: err }, q.model); }
      for (const a of choice?.delta?.annotations ?? []) if (a.url_citation && !citations.some((x) => x.url === a.url_citation!.url)) citations.push({ url: a.url_citation.url, title: a.url_citation.title ?? a.url_citation.url });
      if (choice?.delta?.content) { text += choice.delta.content; q.onText?.(text); }
      if (choice?.finish_reason) finish = choice.finish_reason;
    };
    for await (const bytes of r.body as unknown as AsyncIterable<Uint8Array>) {
      alive();
      tail += decode.decode(bytes, { stream: true });
      const lines = tail.split(/\r?\n/);
      tail = lines.pop()!;
      lines.forEach(take);
    }
    take(tail);
    if (spent) q.onCost?.(spent);
    if (finish === 'length') throw new OutOfRoom(`${q.model} ran out of room before finishing.`, 502, true);
    if (finish === 'content_filter') throw new ApiError(`${q.model} declined to write this.`, 403, true);
    if (!text.trim()) throw new ApiError(`${q.model} sent back nothing.`, 502, false);
    return { text, citations };
  } catch (e) {
    if (quiet.signal.aborted && !q.signal?.aborted) throw new ApiError(`${q.model} stopped responding.`, 504, false);
    if (e instanceof TypeError) throw new ApiError('Could not reach OpenRouter. Check the connection.', 503, false);
    throw e;
  } finally { clearTimeout(timer); }
}

/** Finds the JSON in a reply, with or without a code fence or a sentence around it. */
export function readJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(t); } catch { /* look inside */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) try { return JSON.parse(t.slice(a, b + 1)); } catch { /* give up below */ }
  throw new ApiError('The reply was not valid JSON.', 502, false);
}
export async function chatJson(q: ChatRequest & { schema: Schema }): Promise<unknown> {
  for (let n = 1; ; n++) {
    const { text } = await chat(q);
    try { return readJson(text); } catch (e) { if (n >= 2) throw e; }
  }
}

/* ---------- speech ---------- */

const speechInfo = async (id: string) => (await models().catch(() => null))?.speech.find((s) => s.id === id);
/** Speech replies carry no bill, so it is worked out: characters in, plus 25 audio tokens for each second back. */
export async function speechCost(model: string, input: string, seconds: number): Promise<number> {
  const m = await speechInfo(model);
  return m ? (m.price * input.length + m.out * seconds * 25) / 1e6 : 0;
}

export async function speak(o: { model: string; voice: string; input: string; signal?: AbortSignal }): Promise<{ audio: Buffer; kind: 'mp3' | 'wav' }> {
  const m = await speechInfo(o.model), kind = m?.format ?? 'mp3';
  return patiently(async () => {
    let r: Response;
    try {
      r = await fetch(`${OPENROUTER}/audio/speech`, {
        method: 'POST', headers: headers(), signal: o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000),
        body: JSON.stringify({ model: o.model, voice: o.voice, input: o.input, response_format: kind, ...(m?.directions ? { instructions: DELIVERY } : {}) }),
      });
    } catch (e) { if (o.signal?.aborted) throw o.signal.reason; throw new ApiError('The narration request did not get through.', 503, false); }
    if (!r.ok) throw explain(r.status, await bodyOf(r), o.model, waitSeconds(r));
    const audio = Buffer.from(await r.arrayBuffer());
    if (audio.length < 200) throw new ApiError(`${o.model} sent back silence.`, 502, false);
    return { audio, kind };
  }, o.signal);
}
