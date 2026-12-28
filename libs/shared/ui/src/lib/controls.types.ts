import type { VariantProps } from 'class-variance-authority';
import type { FIELD_VARIANTS, fieldVariants } from './controls.constants';

export type FieldVariant = (typeof FIELD_VARIANTS)[number];

export type FieldSize = NonNullable<VariantProps<typeof fieldVariants>['size']>;
