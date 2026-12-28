import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge must know the design system's tokens added in theme.css:
// otherwise `text-lead` would be taken for a color and override `text-primary-foreground`.
export const twMerge = extendTailwindMerge<'min-h-control'>({
  extend: {
    theme: {
      // the type roles (type.css) and the controls' sizes (tailwind-theme.css): sizes, never colours
      text: [
        'eyebrow',
        'punchline',
        'display-lg',
        'display-md',
        'display-sm',
        'lead',
        'control-sm',
        'control-md',
        'control-lg',
        'control-xl',
        'input-sm',
        'input-md',
        'input-lg',
        'input-xl',
      ],
      tracking: ['display', 'brand'],
      animate: ['enter', 'spinner', 'pop-in', 'sheet-up', 'fade-up'],
      spacing: ['control-sm', 'control-md', 'control-lg', 'control-xl'],
      radius: [
        'control',
        'field',
        'card',
        'panel',
        'pill',
        'tag',
        'tile',
        'button',
        'button-lg',
        'input',
        'input-lg',
      ],
      shadow: ['lift', 'popover', 'panel', 'dropdown', 'float', 'raise'],
      font: ['control'],
    },
    // a height the app sets (h-7, size-8) replaces a size's minimum height (min-h-control-*): a button made smaller by a
    // class is that small. A minimum set after a height keeps both. Any other minimum (min-h-[200px]) stays beside a
    // height: they are separate properties.
    classGroups: {
      'min-h-control': [{ 'min-h': ['control-sm', 'control-md', 'control-lg', 'control-xl'] }],
    },
    conflictingClassGroups: {
      h: ['min-h-control'],
      size: ['min-h-control'],
      'min-h': ['min-h-control'],
      'min-h-control': ['min-h'],
    },
  },
});
