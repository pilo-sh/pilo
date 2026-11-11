import type { ClassValue } from 'clsx';
import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['3xs', '2xs', 'ui-sm', 'note', 'ui', 'ui-lg', 'display', 'eyebrow', 'punchline', 'display-lg', 'display-md', 'display-sm', 'lead', 'control-sm', 'control-md', 'control-lg', 'control-xl', 'input-sm', 'input-md', 'input-lg', 'input-xl'],
      tracking: ['display', 'brand'],
      animate: ['enter', 'spinner', 'pop-in', 'sheet-up', 'fade-up'],
      spacing: ['control-sm', 'control-md', 'control-lg', 'control-xl'],
      radius: ['control', 'field', 'card', 'panel', 'pill', 'button', 'button-lg', 'input', 'input-lg'],
      font: ['control'],
      breakpoint: ['phone', 'split'],
    },
    conflictingClassGroups: {
      h: ['min-h'],
      size: ['min-h'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
