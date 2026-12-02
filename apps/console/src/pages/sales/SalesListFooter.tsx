import { LoadMore } from '@/components/patterns/ListToolbar';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';

// Under a sales list: how many rows are shown and in what order on the left, the next page on
// the right.
export function SalesListFooter({
  shown,
  hasMore,
  loading,
  onLoad,
  note,
}: {
  shown: number;
  hasMore: boolean;
  loading: boolean;
  onLoad: () => void;
  note: string;
}) {
  const { t, locale } = useI18n();
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-3 px-1">
      <p className="text-[13px] text-foreground-secondary tabular-nums">
        {t('sales.shown', shown, { count: formatNumber(locale, shown) })} · {note}
      </p>
      <LoadMore hasMore={hasMore} loading={loading} onLoad={onLoad} />
    </div>
  );
}
