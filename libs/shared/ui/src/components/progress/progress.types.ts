import type { PROGRESS_TONES } from './progress.constants';

export type ProgressTone = (typeof PROGRESS_TONES)[number];

export type ProgressSize = 'sm' | 'md' | 'lg';
