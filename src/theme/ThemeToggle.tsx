import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from './theme';

/** Switches between light and dark mode. `onDark` styles it for a navy background (the landing page band). */
export const ThemeToggle: React.FC<{ onDark?: boolean; className?: string }> = ({ onDark = false, className = '' }) => {
  const [theme, setTheme] = useTheme();
  const dark = theme === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className={`relative w-9 h-9 inline-flex items-center justify-center rounded-xl transition-colors ${
        onDark ? 'text-white/90 hover:text-white hover:bg-white/15 border border-white/25' : 'text-slate-500 hover:text-navy-800 hover:bg-slate-100'
      } ${className}`}
    >
      {dark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
    </button>
  );
};
