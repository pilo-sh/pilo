import { cva } from 'class-variance-authority';

// A card's padding is one decision: `size` sets --card-p (the inset of the card and of its parts) and --card-gap (the
// space between its parts). md is the shadcn card (24px), none leaves the inside to the content (an image, a table).
// The parts read --card-p with md as fallback, so a part used outside a card keeps its padding.
// `variant`: default (border and a small shadow), outline (border only, on the page's background), flat (a muted
// surface, no border, no shadow).
export const cardVariants = cva('flex flex-col gap-(--card-gap) rounded-card py-(--card-p)', {
  variants: {
    variant: {
      default: 'bg-card text-card-foreground border shadow-sm',
      outline: 'bg-transparent text-foreground border',
      flat: 'bg-muted text-foreground',
    },
    size: {
      none: '[--card-p:0px] [--card-gap:0px]',
      sm: '[--card-p:--spacing(4)] [--card-gap:--spacing(4)]',
      md: '[--card-p:--spacing(6)] [--card-gap:--spacing(6)]',
      lg: '[--card-p:--spacing(8)] [--card-gap:--spacing(8)]',
    },
  },
  defaultVariants: { variant: 'default', size: 'md' },
});
