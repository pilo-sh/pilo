import {
  siApple,
  siAuth0,
  siDiscord,
  siFacebook,
  siGithub,
  siGitlab,
  siGoogle,
  siKeycloak,
  siOkta,
  siPaddle,
  siStripe,
  siX,
  type SimpleIcon,
} from 'simple-icons';
import type { BadgeVariants } from '@shadcnstack/react/components/badge';
import type { AvatarTone, StatusTone } from './patterns.types';

export const STATUS_BADGE_VARIANTS: Readonly<
  Record<StatusTone, NonNullable<BadgeVariants['variant']>>
> = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  info: 'info',
  neutral: 'muted',
  brand: 'brand',
};

// Rows a loading table shows before its data.
export const SKELETON_ROWS = 5;

// A trend chart's height inside a KPI card, and how many ticks its value axis carries.
export const TREND_CHART_HEIGHT = 160;
export const TREND_CHART_TICKS = 3;

// The brands whose mark the console draws, by the id the API uses (sign-in providers, payment
// providers). Microsoft and LinkedIn are left out of simple-icons at their request: they read
// as an initial tile, like any provider not listed.
export const BRAND_ICONS: Readonly<Record<string, SimpleIcon>> = {
  apple: siApple,
  auth0: siAuth0,
  discord: siDiscord,
  facebook: siFacebook,
  github: siGithub,
  gitlab: siGitlab,
  google: siGoogle,
  keycloak: siKeycloak,
  okta: siOkta,
  paddle: siPaddle,
  stripe: siStripe,
  x: siX,
};

// Brands whose mark is black or near-black: drawn in the ink, so they stay visible in dark mode.
export const INK_BRANDS: ReadonlySet<string> = new Set(['apple', 'github', 'x', 'keycloak']);

// Tile sizes (px) and the mark inside them.
export const MARK_SIZES = {
  sm: { tile: 24, mark: 14, text: 'text-[10px]' },
  md: { tile: 32, mark: 18, text: 'text-xs' },
  lg: { tile: 44, mark: 24, text: 'text-sm' },
} as const;

// The soft colours initials sit on, picked from a stable hash of the customer's id, so one
// customer keeps one colour everywhere.
export const AVATAR_TONES: readonly AvatarTone[] = [
  { bg: 'oklch(0.94 0.04 263)', fg: 'oklch(0.42 0.14 263)' },
  { bg: 'oklch(0.94 0.05 158)', fg: 'oklch(0.42 0.1 158)' },
  { bg: 'oklch(0.95 0.05 75)', fg: 'oklch(0.48 0.11 60)' },
  { bg: 'oklch(0.94 0.04 20)', fg: 'oklch(0.48 0.14 25)' },
  { bg: 'oklch(0.94 0.04 300)', fg: 'oklch(0.45 0.13 300)' },
  { bg: 'oklch(0.94 0.04 200)', fg: 'oklch(0.44 0.09 210)' },
  { bg: 'oklch(0.94 0.03 120)', fg: 'oklch(0.44 0.08 125)' },
  { bg: 'oklch(0.93 0.01 260)', fg: 'oklch(0.4 0.02 260)' },
];

// A list toolbar's search wears the field face of the selects and buttons beside it (the kit's
// fieldVariants: hairline, page background, small shadow, the same focus ring), at their height;
// shadcnstack's own search field is a filled 48 px page search.
export const TOOLBAR_SEARCH_CLASS =
  'h-control-md w-full text-sm sm:w-72 rounded-[var(--radius-button)] border border-input bg-background shadow-xs focus-within:border-ring focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--ring)_50%,transparent)]';
