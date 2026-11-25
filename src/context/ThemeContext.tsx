import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ThemeMode } from '../types';

const STORAGE_KEY_THEME = 'theme';

function getSavedTheme(): ThemeMode | null {
  try {
    const t = localStorage.getItem(STORAGE_KEY_THEME);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
}

function getInitialTheme(): ThemeMode {
  const fromDom = document.documentElement.getAttribute('data-theme');
  if (fromDom === 'light' || fromDom === 'dark') return fromDom;
  const saved = getSavedTheme();
  if (saved) return saved;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  registerWaveRedraw: (fn: (() => void) | null) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

type DocWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const waveRedrawRef = useRef<(() => void) | null>(null);
  const seqRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const registerWaveRedraw = useCallback((fn: (() => void) | null) => {
    waveRedrawRef.current = fn;
  }, []);

  const applyThemeDom = useCallback((next: ThemeMode, animate: boolean) => {
    const root = document.documentElement;
    const reducedMotion = Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    const seq = ++seqRef.current;

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const doc = document as DocWithViewTransition;

    if (animate && !reducedMotion) {
      if (typeof doc.startViewTransition === 'function') {
        root.classList.remove('theme-transitioning');
        root.classList.add('theme-switching', 'theme-vt-active');
        const vt = doc.startViewTransition(() => {
          root.setAttribute('data-theme', next);
          setTheme(next);
          waveRedrawRef.current?.();
        });
        vt.ready.catch(() => {});
        vt.finished
          .catch(() => {})
          .finally(() => {
            if (seq !== seqRef.current) return;
            root.classList.remove('theme-switching', 'theme-vt-active');
          });
      } else {
        root.classList.remove('theme-switching', 'theme-vt-active');
        root.classList.add('theme-transitioning');
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          if (seq !== seqRef.current) return;
          root.setAttribute('data-theme', next);
          setTheme(next);
          waveRedrawRef.current?.();
          timerRef.current = window.setTimeout(() => {
            if (seq !== seqRef.current) return;
            root.classList.remove('theme-transitioning');
            timerRef.current = null;
          }, 450);
        });
      }
    } else {
      root.classList.remove('theme-transitioning', 'theme-vt-active');
      root.classList.add('theme-switching');
      root.setAttribute('data-theme', next);
      setTheme(next);
      waveRedrawRef.current?.();
      void root.offsetHeight;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (seq !== seqRef.current) return;
          root.classList.remove('theme-switching');
        });
      });
    }
  }, []);

  useEffect(() => {
    applyThemeDom(getInitialTheme(), false);

    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (!mq || !mq.addEventListener) return;

    const onChange = (e: MediaQueryListEvent) => {
      if (!getSavedTheme()) {
        applyThemeDom(e.matches ? 'dark' : 'light', true);
      }
    };
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [applyThemeDom]);

  const toggleTheme = useCallback(() => {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next: ThemeMode = current === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(STORAGE_KEY_THEME, next);
    } catch {
      // ignore storage restriction
    }
    applyThemeDom(next, true);
  }, [applyThemeDom]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, registerWaveRedraw }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
