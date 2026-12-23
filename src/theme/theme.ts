/**
 * Light and dark mode. The choice is kept in this browser; until one is made, the portal follows the device's setting.
 * Dark mode is the `dark` class on <html> (index.html sets it before the first paint, so pages don't flash white);
 * its colours come from dark.generated.css.
 */
import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'tagging360.theme';
const EVENT = 'tagging360:theme';

const systemTheme = (): Theme => (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const savedTheme = (): Theme | null => {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
};
export const currentTheme = (): Theme => savedTheme() ?? systemTheme();

function apply(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  document.documentElement.style.colorScheme = t;
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode: still switch for this page */
  }
  apply(t);
  window.dispatchEvent(new Event(EVENT));
}

/** the theme in use, kept in step across every toggle on the page and with the device while no choice is saved */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, set] = useState<Theme>(currentTheme);
  useEffect(() => {
    const sync = () => {
      const t = currentTheme();
      apply(t);
      set(t);
    };
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    mq?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
      mq?.removeEventListener?.('change', sync);
    };
  }, []);
  return [theme, setTheme];
}
