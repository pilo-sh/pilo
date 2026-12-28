import type { ProgressTone, ProgressSize } from './progress.types';

// `tone` colours the bar (the track is the same colour at 20%): primary by default, brand, or a state. `size` is the
// bar's height: sm 4px, md 8px (the default), lg 12px.
export const PROGRESS_TONES = ['primary', 'brand', 'success', 'warning', 'danger', 'info'] as const;

export const progressTone: Record<ProgressTone, { track: string; bar: string }> = {
  primary: { track: 'bg-primary/20', bar: 'bg-primary' },
  brand: { track: 'bg-brand/20', bar: 'bg-brand' },
  success: { track: 'bg-success/20', bar: 'bg-success' },
  warning: { track: 'bg-warning/20', bar: 'bg-warning' },
  danger: { track: 'bg-destructive/20', bar: 'bg-destructive' },
  info: { track: 'bg-info/20', bar: 'bg-info' },
};

export const progressSize: Record<ProgressSize, string> = { sm: 'h-1', md: 'h-2', lg: 'h-3' };
