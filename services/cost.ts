import type { Film, Role } from '../engine/types.ts';
import type { Voice } from '../engine/voices.ts';
import type { Crew, SpeechModel, TextModel } from './api.ts';

/**
 * What a film should cost, from tokens measured on real runs, from the smallest models to the largest.
 * Each pair is tokens in and tokens out. Good to about a quarter either way.
 */
const FILM: Partial<Record<Role, [number, number]>> = { researcher: [80_000, 4000], writer: [4000, 1400], director: [3000, 1900] };
const SCENE: Partial<Record<Role, [number, number]>> = { illustrator: [4500, 4500], animator: [15_000, 10_000], critic: [4000, 200] };
/** The web search itself has a price, whichever model asks for it. */
const SEARCH = 0.035;
/** One scene is about 340 characters of narration, which take about 26 seconds to say, at 25 audio tokens a second. */
export const reading = (v: Voice, speech: SpeechModel[], chars = 340, seconds = chars / 13) => { const m = speech.find((s) => s.id === v.model); return m ? (m.price * chars + m.out * seconds * 25) / 1e6 : 0; };

export function estimate(crew: Crew, models: TextModel[], speech: SpeechModel[], o: Film['options']): number {
  const price = (r: string, [i, out]: [number, number]) => { const m = models.find((x) => x.id === crew[r as Role]); return m ? (i * m.prompt + out * m.completion) / 1e6 : 0; };
  const sum = (load: Partial<Record<Role, [number, number]>>) => Object.entries(load).reduce((n, [r, l]) => n + (r === 'researcher' && !o.research ? 0 : price(r, l)), 0);
  return sum(FILM) + (o.research ? SEARCH : 0) + o.scenes * (sum(SCENE) + (o.narrate ? reading({ model: crew.narrator, voice: crew.voice }, speech) : 0));
}
/** The narrator is hired separately, so a different voice does not make it a different crew. */
export const sameCrew = (a: Crew, b: Crew) => (Object.keys(b) as (keyof Crew)[]).every((k) => k === 'narrator' || k === 'voice' || a[k] === b[k]);
export const swapCrew = (now: Crew, to: Crew): Crew => ({ ...to, narrator: now.narrator, voice: now.voice });
