import type { ThemePreference } from './shell.types';

export const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'system', 'dark'];

// The sidebar's width (navigation v2: 240 px, no collapse).
export const SIDEBAR_WIDTH = '15rem';

// The system's dark scheme, followed while the admin keeps « System ».
export const DARK_QUERY = '(prefers-color-scheme: dark)';
