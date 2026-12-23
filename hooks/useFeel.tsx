import { MotionConfig, useReducedMotion, type Transition } from 'motion/react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** One spring runs the whole site. The tuner on the front page changes it, and everything follows. */
export type Spring = { stiffness: number; damping: number };
export const FACTORY: Spring = { stiffness: 260, damping: 17 };

type Feel = { spring: Spring; setSpring: (s: Spring) => void; still: boolean; move: Transition };
const Context = createContext<Feel | null>(null);

function remembered(): Spring {
  try {
    const s = JSON.parse(localStorage.getItem('feel') ?? '') as Spring;
    if (s.stiffness >= 40 && s.stiffness <= 700 && s.damping >= 4 && s.damping <= 60) return s;
  } catch { /* first visit */ }
  return FACTORY;
}

export function FeelProvider({ children }: { children: ReactNode }) {
  const [spring, setSpring] = useState(remembered);
  const still = useReducedMotion() ?? false;
  useEffect(() => { try { localStorage.setItem('feel', JSON.stringify(spring)); } catch { /* private window */ } }, [spring]);
  const value = useMemo<Feel>(() => ({ spring, setSpring, still, move: still ? { duration: 0 } : { type: 'spring', ...spring } }), [spring, still]);
  return <Context value={value}><MotionConfig reducedMotion="user" transition={value.move}>{children}</MotionConfig></Context>;
}
export function useFeel(): Feel {
  const f = useContext(Context);
  if (!f) throw new Error('useFeel needs a FeelProvider above it');
  return f;
}
