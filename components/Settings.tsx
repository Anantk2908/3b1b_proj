import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Shared } from '../App.tsx';
import type { Role } from '../engine/types.ts';
import { api, type Crew, type KeyState, type Preset, type SpeechModel, type TextModel } from '../services/api.ts';
import { PALETTES } from '../engine/color.ts';
import { estimate, reading, sameCrew, swapCrew } from '../services/cost.ts';
import { CREW, Ghost, Icon, money, Press } from './Bits.tsx';
import { Casting } from './Voices.tsx';


export function Settings({ why, keyState, onKey, onClose, tell }: { why?: string; keyState: KeyState | null; onKey: (k: KeyState) => void; onClose: () => void; tell: Shared['tell'] }) {
  const box = useRef<HTMLDialogElement>(null);
  const [key, setKey] = useState(''), [checking, setChecking] = useState(false), [error, setError] = useState('');
  const [crew, setCrew] = useState<Crew | null>(null), [presets, setPresets] = useState<Record<string, Preset>>({}), [models, setModels] = useState<TextModel[] | null>(null), [speech, setSpeech] = useState<SpeechModel[]>([]);
  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => {
    api.crew().then((r) => { setCrew(r.crew); setPresets(r.presets); }, (e: Error) => tell(e.message));
    api.models().then((r) => { setModels(r.text); setSpeech(r.speech); }, () => setModels([]));
  }, [tell]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setChecking(true); setError('');
    try { const k = await api.saveKey(key.trim()); setKey(''); onKey(k); } catch (x) { setError((x as Error).message); } finally { setChecking(false); }
  };
  // The choice shows at once, and goes back if it could not be saved.
  const choose = (next: Crew) => { const was = crew; setCrew(next); api.saveCrew(next).catch((e: Error) => { setCrew(was); tell(e.message); }); };
  const latest = models?.filter((m) => m.id.startsWith('~')) ?? [], rest = models?.filter((m) => !m.id.startsWith('~')) ?? [], voices = speech.find((s) => s.id === crew?.narrator)?.voices ?? [];

  return (
    <dialog ref={box} className="settings" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }} aria-label="Settings">
      <motion.div className="settings-in" initial={{ y: 60, rotate: -1.5, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }}>
        <div className="settings-top"><h2>Settings</h2><Press tone="bare" aria-label="Close" onClick={() => box.current?.close()}><Icon name="close" /></Press></div>
        {why && <p className="why">{why}</p>}
        <form onSubmit={(e) => void save(e)} className="keyform">
          <label htmlFor="key">OpenRouter key</label>
          <div><input id="key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={keyState?.key === 'ok' ? 'A key is saved. Paste another to replace it' : 'sk-or-...'} /><Press type="submit" tone="loud" disabled={!key.trim() || checking}>{checking ? 'Checking' : 'Save'}</Press></div>
          <p className={error ? 'bad' : ''}>{error || (keyState?.key === 'ok' ? `Working. ${keyState.left != null ? `$${keyState.left.toFixed(2)} left on this key.` : `$${(keyState.used ?? 0).toFixed(2)} used so far, no limit set.`}` : keyState?.key === 'bad' ? keyState.message : <>Get one at <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">openrouter.ai/keys</a>. It stays in a file on this computer.</>)}</p>
        </form>

        <h3>Who does the work</h3>
        <div className="presets">
          {crew ? Object.entries(presets).map(([id, p]) => <Press key={id} className="preset" aria-pressed={sameCrew(crew, p.crew)} onClick={() => choose(swapCrew(crew, p.crew))}><b>{p.name}</b><span>{p.about}</span><em>{models?.length ? `about ${money(estimate(swapCrew(crew, p.crew), models, speech, { scenes: 4, research: true, narrate: true }))} for four scenes` : ' '}</em></Press>) : [0, 1, 2].map((i) => <Ghost key={i} h={118} r={16} order={i} />)}
        </div>
        <h3>Who reads it</h3>
        {crew ? <Casting palette={PALETTES.picturebook} chosen={{ model: crew.narrator, voice: crew.voice }} onChoose={(r) => choose({ ...crew, narrator: r.model, voice: r.voice })} price={(v) => (speech.length ? `${money(4 * reading(v, speech))} a film` : null)} /> : <Ghost h={150} r={16} />}
        <p className="aside">Press one to hear them. New films use the one you picked. To change a film you already have, open it and press its narrator.</p>
        <details>
          <summary>Pick a model for each job</summary>
          <div className="jobs">
            {crew && models ? (Object.keys(CREW) as Role[]).map((r) => (
              <label key={r}><span>{CREW[r].name}</span>
                <select value={crew[r]} onChange={(e) => choose({ ...crew, [r]: e.target.value, ...(r === 'narrator' ? { voice: speech.find((s) => s.id === e.target.value)?.voices[0] ?? crew.voice } : {}) })}>
                  {r === 'narrator' ? <>{!speech.some((s) => s.id === crew.narrator) && <option>{crew.narrator}</option>}{speech.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</> : <>
                    {!models.some((m) => m.id === crew[r]) && <option>{crew[r]}</option>}
                    <optgroup label="Always the newest version">{latest.map((m) => <Choice key={m.id} m={m} />)}</optgroup>
                    <optgroup label="Everything else">{rest.map((m) => <Choice key={m.id} m={m} />)}</optgroup></>}
                </select></label>
            )) : [0, 1, 2, 3].map((i) => <Ghost key={i} h={42} order={i} />)}
            {crew && voices.length > 0 && <label><span>Voice</span><select value={crew.voice} onChange={(e) => choose({ ...crew, voice: e.target.value })}>{voices.map((v) => <option key={v}>{v}</option>)}</select></label>}
          </div>
        </details>
      </motion.div>
    </dialog>
  );
}
const Choice = ({ m }: { m: TextModel }) => <option value={m.id}>{m.name} · {m.prompt + m.completion === 0 ? 'free' : `$${+m.prompt.toFixed(2)} in, $${+m.completion.toFixed(2)} out`}</option>;
