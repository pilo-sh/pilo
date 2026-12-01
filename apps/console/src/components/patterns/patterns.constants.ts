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
