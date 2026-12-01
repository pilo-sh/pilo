import { Button } from '@shadcnstack/react/components/button';
import { SearchField } from '@shadcnstack/react/components/search-field';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n';

// Above a list: the search, then its filters.
export function ListToolbar({
  search,
  onSearch,
  placeholder,
  children,
}: {
  search?: string;
  onSearch?: (value: string) => void;
  placeholder?: string;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {onSearch && (
        <SearchField
          value={search ?? ''}
          onValueChange={onSearch}
          placeholder={placeholder ?? t('patterns.search')}
          clearLabel={t('patterns.clear')}
          aria-label={placeholder ?? t('patterns.search')}
          // shadcnstack's search field is 48 px tall (a page search); a toolbar's matches its
          // selects and buttons.
          className="h-control-md w-full text-sm sm:w-72"
        />
      )}
      {children}
    </div>
  );
}

// The next page of a list paginated by cursor.
export function LoadMore({
  hasMore,
  loading,
  onLoad,
  label,
}: {
  hasMore: boolean;
  loading: boolean;
  onLoad: () => void;
  label?: string;
}) {
  const { t } = useI18n();
  if (!hasMore) return null;
  return (
    <div className="flex justify-center">
      <Button variant="outline" size="sm" disabled={loading} onClick={onLoad}>
        {loading ? t('patterns.loading') : (label ?? t('patterns.loadMore'))}
      </Button>
    </div>
  );
}
