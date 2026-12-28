import type { TableDensity } from './table.types';

// The table's look is decided once, on <Table>: `variant="plain"` drops the row hover (a static table of figures),
// `density` sets the header height and the cell padding through --table-head-h, --table-cell-px and --table-cell-py,
// which the parts read with the default as fallback.
export const TABLE_VARIANTS = ['default', 'plain'] as const;

export const TABLE_DENSITIES = ['compact', 'default', 'relaxed'] as const;

export const tableDensity: Record<TableDensity, string> = {
  compact:
    '[--table-head-h:--spacing(8)] [--table-cell-px:--spacing(2)] [--table-cell-py:--spacing(1)]',
  default: '',
  relaxed:
    '[--table-head-h:--spacing(12)] [--table-cell-px:--spacing(3)] [--table-cell-py:--spacing(3)]',
};
