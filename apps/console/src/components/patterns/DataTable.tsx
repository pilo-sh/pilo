import type { CSSProperties } from 'react';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@shadcnstack/react/components/empty';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@shadcnstack/react/components/table';
import { cn } from '@shadcnstack/react/lib/utils';
import { useNavigate } from 'react-router';
import { EmptyState } from './EmptyState';
import { SKELETON_ROWS } from './patterns.constants';
import type { DataColumn, EmptyContent as EmptyText } from './patterns.types';

// Every list of the console: columns, rows, and what it shows while loading or when empty. A row
// with a link opens its page on click; the first cell holds the real link for the keyboard.
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  rowHref,
  onRowClick,
  loading,
  empty,
}: {
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[] | undefined;
  rowKey: (row: Row) => string;
  rowHref?: (row: Row) => string | undefined;
  // In place of a page: what a click on the row does (a sheet over the list).
  onRowClick?: (row: Row) => void;
  loading?: boolean;
  empty: EmptyText;
}) {
  const navigate = useNavigate();
  if (!loading && rows && rows.length === 0) {
    if (empty.icon) {
      return (
        <EmptyState
          icon={empty.icon}
          title={empty.title}
          description={empty.description}
          action={empty.action}
        />
      );
    }
    return (
      <Empty className="rounded-card border border-border py-14">
        <EmptyHeader>
          <EmptyTitle>{empty.title}</EmptyTitle>
          {empty.description && <EmptyDescription>{empty.description}</EmptyDescription>}
        </EmptyHeader>
        {empty.action && <EmptyContent>{empty.action}</EmptyContent>}
      </Empty>
    );
  }
  return (
    <div
      className="overflow-hidden rounded-card border border-border bg-card"
      // 16 px from the edges, 12 px above and below a row: rows about 44 px tall.
      style={{ '--table-cell-px': '1rem', '--table-cell-py': '0.75rem' } as CSSProperties}
    >
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.id}
                className={cn(
                  'h-9 text-xs font-medium text-foreground-secondary',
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
          {loading || !rows
            ? Array.from({ length: SKELETON_ROWS }, (_, index) => (
                <TableRow key={index}>
                  {columns.map((column) => (
                    <TableCell key={column.id}>
                      <Skeleton className="h-4 w-full max-w-40" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : rows.map((row) => {
                const href = rowHref?.(row);
                const clickable = href !== undefined || onRowClick !== undefined;
                return (
                  <TableRow
                    key={rowKey(row)}
                    className={cn('text-sm', clickable && 'cursor-pointer')}
                    onClick={
                      clickable
                        ? (event) => {
                            const target = event.target as HTMLElement;
                            // A click in a portal (a row's menu, a dialog) bubbles through React
                            // to the row without being in it.
                            if (!event.currentTarget.contains(target)) return;
                            if (target.closest('a,button')) return;
                            if (href === undefined) onRowClick?.(row);
                            else void navigate(href);
                          }
                        : undefined
                    }
                  >
                    {columns.map((column) => (
                      <TableCell
                        key={column.id}
                        className={cn(
                          column.numeric && 'text-right tabular-nums',
                          column.className,
                        )}
                      >
                        {column.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
        </TableBody>
      </Table>
    </div>
  );
}
