import type { CSSProperties } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@shadcnstack/react/components/table';
import { cn } from '@shadcnstack/react/lib/utils';
import type { DataColumn } from '@/components/patterns/patterns.types';

// A table inside a Section, as on Stripe's customer page: no frame, a 12px header over a
// hairline, 14px rows divided by hairlines, figures on the right.
export function SectionTable<Row>({
  columns,
  rows,
  rowKey,
  label,
}: {
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  label?: string;
}) {
  return (
    <Table
      aria-label={label}
      containerClassName="-mt-3"
      style={{ '--table-cell-px': '0.5rem', '--table-cell-py': '0.625rem' } as CSSProperties}
    >
      <TableHeader>
        <TableRow className="border-border hover:bg-transparent">
          {columns.map((column, index) => (
            <TableHead
              key={column.id}
              className={cn(
                'h-9 text-xs font-medium text-foreground-secondary',
                index === 0 && 'pl-0',
                column.numeric && 'text-right',
                column.className,
              )}
            >
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={rowKey(row)} className="border-border text-sm">
            {columns.map((column, index) => (
              <TableCell
                key={column.id}
                className={cn(
                  index === 0 && 'pl-0',
                  column.numeric && 'text-right tabular-nums',
                  column.className,
                )}
              >
                {column.cell(row)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
