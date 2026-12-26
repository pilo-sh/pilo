import { Button } from '@shadcnstack/react/components/button';
import { SearchX, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { SalesListFooter } from './SalesListFooter';

// A sales list under its toolbar: the failed read (a search the API refuses says so in words),
// the empty list (nothing yet, with the action that fills it, or nothing matching, with a way to
// clear the filters), else the table and its footer.
export function SalesTable<Row>({
  columns,
  rows,
  rowKey,
  rowHref,
  onRowClick,
  loading,
  error,
  invalidSearch,
  onRetry,
  filtered,
  onClearFilters,
  empty,
  noMatch,
  hasMore,
  loadingMore,
  onLoadMore,
  note,
}: {
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[] | undefined;
  rowKey: (row: Row) => string;
  rowHref?: (row: Row) => string;
  // Instead of a link: what a click on the row does (a sheet opens).
  onRowClick?: (row: Row) => void;
  loading: boolean;
  error: unknown;
  // The words for a search the API refused, when it did.
  invalidSearch?: string | undefined;
  onRetry: () => void;
  filtered: boolean;
  onClearFilters: () => void;
  empty: { icon: LucideIcon; title: string; description: string; action: ReactNode };
  noMatch: string;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  note: string;
}) {
  const { t } = useI18n();
  if (error) {
    return invalidSearch ? (
      <p className="text-sm text-destructive" role="alert">
        {invalidSearch}
      </p>
    ) : (
      <ErrorAlert error={error} onRetry={onRetry} />
    );
  }
  if (!loading && rows?.length === 0) {
    return filtered ? (
      <EmptyState
        icon={SearchX}
        title={noMatch}
        description={t('sales.empty.noMatchHint')}
        action={
          <Button variant="outline" size="sm" onClick={onClearFilters}>
            {t('sales.empty.clearFilters')}
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={empty.icon}
        title={empty.title}
        description={empty.description}
        action={empty.action}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={rowKey}
        rowHref={rowHref}
        onRowClick={onRowClick}
        loading={loading}
        empty={{ title: noMatch }}
      />
      {rows && rows.length > 0 && (
        <SalesListFooter
          shown={rows.length}
          hasMore={hasMore}
          loading={loadingMore}
          onLoad={onLoadMore}
          note={note}
        />
      )}
    </div>
  );
}
