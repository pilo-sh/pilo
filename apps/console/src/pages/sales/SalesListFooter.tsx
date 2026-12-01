import { LoadMore } from '@/components/patterns/ListToolbar';

// Under a sales list: the next page on the left, the order of the rows on the right.
export function SalesListFooter({
  hasMore,
  loading,
  onLoad,
  note,
}: {
  hasMore: boolean;
  loading: boolean;
  onLoad: () => void;
  note: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <LoadMore hasMore={hasMore} loading={loading} onLoad={onLoad} />
      <p className="ms-auto text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
