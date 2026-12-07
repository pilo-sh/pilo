import { Button } from '@shadcnstack/react/components/button';
import { SearchField } from '@shadcnstack/react/components/search-field';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n';
import { TOOLBAR_SEARCH_CLASS } from './patterns.constants';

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
          className={TOOLBAR_SEARCH_CLASS}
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
