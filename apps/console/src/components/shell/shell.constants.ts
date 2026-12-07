import type { ThemePreference } from './shell.types';

export const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'system', 'dark'];

// The sidebar's width (navigation v2: 240 px, no collapse).
export const SIDEBAR_WIDTH = '15rem';

// The system's dark scheme, followed while the admin keeps « System ».
export const DARK_QUERY = '(prefers-color-scheme: dark)';

// The API's reference (Scalar), served by the same instance.
export const API_DOCS_PATH = '/docs';

// The search palette's shortcut: ⌘K on Apple systems, Ctrl+K elsewhere.
export const SEARCH_KEY = 'k';
export const APPLE_PLATFORM = /Mac|iPhone|iPad/;

// The palette searches the records once this many characters are typed, and shows this many of
// each kind.
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_RESULTS = 5;
