import { useEffect, useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { updateSettings, useApp } from '../store';

const night = window.matchMedia('(prefers-color-scheme: dark)');
const watch = (f: () => void) => { night.addEventListener('change', f); return () => night.removeEventListener('change', f); };

/** The theme in use. "auto" follows the operating system until the player picks one. */
export function useTheme(): 'light' | 'dark' {
  const choice = useApp((s) => s.settings.theme);
  const system = useSyncExternalStore(watch, () => night.matches);
  return choice === 'auto' ? (system ? 'dark' : 'light') : choice;
}
export function useApplyTheme() {
  const theme = useTheme();
  useEffect(() => { document.documentElement.dataset['theme'] = theme; }, [theme]);
}
export function ThemeButton() {
  const next = useTheme() === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className="theme-btn" onClick={() => updateSettings({ theme: next })} aria-label={`Use ${next} theme`} title={`Use ${next} theme`}>
      {next === 'dark' ? <Moon size={17} aria-hidden /> : <Sun size={17} aria-hidden />}
    </button>
  );
}

/** Northbridge's mark: two towers, one cable, one deck. */
export const Mark = ({ size = 26 }: { size?: number }) => (
  <svg className="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M1 21C5 18 7.500 13 9 7C12 17 20 17 23 7C24.500 13 27 18 31 21" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M9 5V27M23 5V27M0 22.500H32" fill="none" stroke="currentColor" strokeWidth="2.600" />
    <path d="M13 15V22M16 16V22M19 15V22" fill="none" stroke="currentColor" strokeWidth="1.300" />
  </svg>
);
