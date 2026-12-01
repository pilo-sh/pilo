import type { BadgeVariants } from '@shadcnstack/react/components/badge';
import type { StatusTone } from './patterns.types';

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
export const TREND_CHART_HEIGHT = 120;
export const TREND_CHART_TICKS = 3;
