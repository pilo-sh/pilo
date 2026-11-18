import { usePreferredDark } from '@vueuse/core';
import { THEME_PREFERENCES, THEME_STORAGE_KEY } from '~/console.constants';
import type { ThemePreference } from '~/console.types';

function stored(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return THEME_PREFERENCES.includes(value as ThemePreference)
      ? (value as ThemePreference)
      : 'system';
  } catch {
    return 'system';
  }
}

// The console's colour scheme (Trame's theme-light / theme-dark classes on the root). The admin
// picks Light, System or Dark in the account menu; the choice stays in this browser only, and
// nuxt.config.ts applies it before the first paint.
export function useConsoleTheme() {
  const preference = useState<ThemePreference>('theme-preference', stored);
  const systemDark = usePreferredDark();
  const dark = computed(
    () => preference.value === 'dark' || (preference.value === 'system' && systemDark.value),
  );

  function set(value: ThemePreference) {
    preference.value = value;
    try {
      if (value === 'system') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, value);
      }
    } catch {
      // Not remembered: the choice holds until the page is reloaded.
    }
  }

  // Called once, by the app: keeps the root's class in step with the choice and the system.
  function apply() {
    watchEffect(() => {
      const root = document.documentElement.classList;
      root.toggle('theme-dark', dark.value);
      root.toggle('theme-light', !dark.value);
    });
  }

  return { preference, set, apply };
}
