import type { TABLE_VARIANTS, TABLE_DENSITIES } from './table.constants';

export type TableVariant = (typeof TABLE_VARIANTS)[number];

export type TableDensity = (typeof TABLE_DENSITIES)[number];
