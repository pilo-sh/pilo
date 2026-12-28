// The data table's parts — the design system's Table family. Server components.
import * as React from 'react';
import { cn } from '../../lib/utils';
import { tableDensity, type TableDensity, type TableVariant } from '.';

type TableProps = React.ComponentProps<'table'> & {
  variant?: TableVariant;
  density?: TableDensity;
  /** Styles the scrolling wrapper (a border, a max height); `className` styles the <table>. */
  containerClassName?: string;
};

export function Table({ className, variant, density, containerClassName, ...props }: TableProps) {
  return (
    <div
      data-slot="table-container"
      className={cn('relative w-full overflow-auto', containerClassName)}
    >
      <table
        data-slot="table"
        data-variant={variant}
        data-density={density}
        className={cn(
          'group/table w-full caption-bottom text-sm',
          density && tableDensity[density],
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return <thead data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />;
}

export function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  );
}

export function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn('bg-muted/50 border-t font-medium [&>tr]:last:border-b-0', className)}
      {...props}
    />
  );
}

export function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'hover:bg-muted/50 group-data-[variant=plain]/table:hover:bg-transparent data-[state=selected]:bg-muted border-b transition-colors',
        className,
      )}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'text-foreground h-[var(--table-head-h,--spacing(10))] px-[var(--table-cell-px,--spacing(2))] text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 *:[[role=checkbox]]:translate-y-0.5',
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'px-[var(--table-cell-px,--spacing(2))] py-[var(--table-cell-py,--spacing(2))] align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 *:[[role=checkbox]]:translate-y-0.5',
        className,
      )}
      {...props}
    />
  );
}

export function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('text-muted-foreground mt-4 text-sm', className)}
      {...props}
    />
  );
}

export function TableEmpty({
  className,
  colSpan = 1,
  children,
  ...props
}: React.ComponentProps<'td'> & { colSpan?: number }) {
  return (
    <TableRow>
      <TableCell
        className={cn('p-4 whitespace-nowrap align-middle text-sm text-foreground', className)}
        colSpan={colSpan}
        {...props}
      >
        <div className="flex items-center justify-center py-10">{children}</div>
      </TableCell>
    </TableRow>
  );
}
