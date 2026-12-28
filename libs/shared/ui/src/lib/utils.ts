import type { ClassValue } from 'clsx';
import { clsx } from 'clsx';
import { twMerge } from './utils.constants';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
