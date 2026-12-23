/** The narrators on offer. Each has a recording in public/voices, so listening costs nothing. */
export type Voice = { model: string; voice: string };
export type Reader = Voice & { id: string; name: string; about: string; sample: string; tint: string };

const GEMINI = 'google/gemini-3.8-flash-tts', INWORLD = 'inworld/inworld-tts-2';
export const READERS: Reader[] = [
  { id: 'sulafat', name: 'Sulafat', about: 'Warm', model: GEMINI, voice: 'Sulafat', sample: 'sulafat.wav', tint: 'sun' },
  { id: 'achird', name: 'Achird', about: 'Friendly', model: GEMINI, voice: 'Achird', sample: 'achird.wav', tint: 'leaf' },
  { id: 'algieba', name: 'Algieba', about: 'Smooth', model: GEMINI, voice: 'Algieba', sample: 'algieba.wav', tint: 'cool' },
  { id: 'clive', name: 'Clive', about: 'British and calm', model: INWORLD, voice: 'Clive', sample: 'clive.mp3', tint: 'haze' },
  { id: 'ashley', name: 'Ashley', about: 'Natural', model: INWORLD, voice: 'Ashley', sample: 'ashley.mp3', tint: 'far' },
  { id: 'george', name: 'George', about: 'British storyteller', model: 'elevenlabs/eleven-v4', voice: 'george', sample: 'george.mp3', tint: 'hot' },
  { id: 'budget-george', name: 'Budget George', about: 'The first voice, nearly free', model: 'hexgrad/kokoro-82m', voice: 'bm_george', sample: 'budget-george.mp3', tint: 'paper' },
];
export const readerOf = (v: Voice) => READERS.find((r) => r.model === v.model && r.voice === v.voice);

/** How to read. Only sent to models that take direction. */
export const DELIVERY = 'A warm, friendly storyteller telling a curious friend something wonderful. Relaxed and unhurried, with a smile in the voice, natural pauses, and quiet amusement at the odd parts. Never like an advert or a newsreader.';
