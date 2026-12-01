import { useCallback, useEffect, useState } from 'react';
import { THEME_STORAGE_KEY } from '@/app/nav.constants';
import { DARK_QUERY } from './shell.constants';
import type { ThemePreference } from './shell.types';

function readPreference(): ThemePreference {
  try {
    const kept = localStorage.getItem(THEME_STORAGE_KEY);
    return kept === 'light' || kept === 'dark' ? kept : 'system';
  } catch {
    return 'system';
  }
}

function apply(preference: ThemePreference): void {
  const dark = preference === 'dark' || (preference === 'system' && matchMedia(DARK_QUERY).matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.classList.toggle('light', !dark);
}

// The colour scheme: the admin's choice kept in this browser, or the system's, followed live.
export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(readPreference);

  useEffect(() => {
    apply(preference);
    if (preference !== 'system') return undefined;
    const media = matchMedia(DARK_QUERY);
    const follow = () => apply('system');
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    try {
      if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage refused: the choice lasts this visit.
    }
    setPreferenceState(next);
  }, []);

  return { preference, setPreference };
}
