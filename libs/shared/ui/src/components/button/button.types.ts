import type { VariantProps } from 'class-variance-authority';
import type { buttonVariants } from './button.constants';

export type ButtonVariants = VariantProps<typeof buttonVariants>;

export type ButtonSize = NonNullable<ButtonVariants['size']>;

// The square sizes: the only ones a round button takes.
export type ButtonIconSize = Extract<ButtonSize, `icon${string}`>;
