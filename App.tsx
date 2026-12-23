import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Notices, type Notice } from './components/Bits.tsx';
import { Home } from './components/Home.tsx';
import { Settings } from './components/Settings.tsx';
import { Studio } from './components/Studio.tsx';
import type { Palette } from './engine/types.ts';
import { TOKENS } from './engine/types.ts';
import { FeelProvider, useFeel } from './hooks/useFeel.tsx';
import { api, type KeyState } from './services/api.ts';

const read = () => /^#\/film\/([a-z0-9]+)$/.exec(location.hash)?.[1] ?? null;
/** The whole site takes on the colours of whatever is on stage. */
const wear = (p: Palette) => { for (const t of TOKENS) document.documentElement.style.setProperty(`--${t}`, p[t]); };

function Site() {
  const { still } = useFeel();
  const [film, setFilm] = useState(read), [covering, setCovering] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]), [settings, setSettings] = useState<{ why?: string; then?: () => void } | null>(null);
  const [key, setKey] = useState<KeyState | null>(null), n = useRef(0);

  const refresh = useCallback(() => api.status().then(setKey, () => setKey({ key: 'unknown' })), []);
  useEffect(() => { void refresh(); }, [refresh]);

  // Paper sheets sweep across, and the page changes behind them.
  useEffect(() => {
    let id = 0;
    const turn = () => {
      const next = read();
      if (still) { setFilm(next); window.scrollTo(0, 0); return; }
      setCovering(true);
      clearTimeout(id);
      id = window.setTimeout(() => { setFilm(next); window.scrollTo(0, 0); setCovering(false); }, 430);
    };
    window.addEventListener('hashchange', turn);
    return () => { clearTimeout(id); window.removeEventListener('hashchange', turn); };
  }, [still]);

  const drop = useCallback((id: number) => setNotices((q) => q.filter((x) => x.id !== id)), []);
  const tell = useCallback((text: string, undo?: () => void) => {
    const id = ++n.current;
    setNotices((q) => [...q.slice(-2), { id, text, undo }]);
    setTimeout(() => drop(id), undo ? 6000 : 7000);
  }, [drop]);
  const ask = useCallback((why?: string, then?: () => void) => setSettings({ why, then }), []);
  const shared = useMemo(() => ({ tell, ask, wear, keyState: key, refresh, settingsOpen: !!settings }), [tell, ask, key, refresh, settings]);

  return (
    <>
      {film ? <Studio key={film} id={film} {...shared} /> : <Home {...shared} />}
      <AnimatePresence>
        {covering && ['near', 'hot', 'sun'].map((c, i) => (
          <motion.div key={c} className="sheet" aria-hidden style={{ background: `var(--${c})`, zIndex: 90 + i }}
            initial={{ y: '104%' }} animate={{ y: '0%', transition: { duration: 0.3, delay: i * 0.05, ease: [0.3, 0, 0.1, 1] } }} exit={{ y: '-104%', transition: { duration: 0.42, delay: (2 - i) * 0.06, ease: [0.6, 0, 0.2, 1] } }} />
        ))}
      </AnimatePresence>
      {settings && <Settings why={settings.why} keyState={key} onKey={(k) => { setKey(k); const { then } = settings; if (then && k.key === 'ok') { setSettings(null); then(); } }} onClose={() => setSettings(null)} tell={tell} />}
      <Notices items={notices} drop={drop} />
    </>
  );
}
export type Shared = { tell: (text: string, undo?: () => void) => void; ask: (why?: string, then?: () => void) => void; wear: (p: Palette) => void; keyState: KeyState | null; refresh: () => Promise<void>; settingsOpen: boolean };

export default function App() { return <FeelProvider><Site /></FeelProvider>; }
