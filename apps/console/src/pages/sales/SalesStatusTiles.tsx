import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { cn } from '@shadcnstack/react/lib/utils';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import { SALES_TONE_DOTS } from './sales.constants';
import type { SalesStatusTile } from './sales.types';

// The status filter of a sales list in Stripe's manner: one tile per status (and « All ») with
// its count from the API and a short caption; the chosen tile is outlined in the accent. On a
// narrow screen the row scrolls sideways. Before the counts arrive, tiles of the same size.
export function SalesStatusTiles<Status extends string>({
  label,
  tiles,
  value,
  onValueChange,
}: {
  label: string;
  tiles: readonly SalesStatusTile<Status>[];
  value: Status;
  onValueChange: (value: Status) => void;
}) {
  const { locale } = useI18n();
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-1 flex gap-3 overflow-x-auto p-1 [scrollbar-width:none]"
    >
      {tiles.map((tile) => {
        const selected = tile.id === value;
        return (
          <button
            key={tile.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onValueChange(tile.id)}
            className={cn(
              'flex min-w-36 flex-1 flex-col items-start gap-0.5 rounded-card border bg-card px-4 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected
                ? 'border-brand ring-1 ring-brand'
                : 'border-border hover:border-border-strong hover:bg-muted/40',
            )}
          >
            <span
              className={cn(
                'flex items-center gap-2 text-sm font-medium whitespace-nowrap',
                selected ? 'text-brand-text' : 'text-foreground-secondary',
              )}
            >
              {tile.tone && (
                <span
                  className={cn('size-2 shrink-0 rounded-full', SALES_TONE_DOTS[tile.tone])}
                  aria-hidden="true"
                />
              )}
              {tile.label}
            </span>
            {tile.count === undefined ? (
              <Skeleton className="my-1 h-6 w-10" />
            ) : (
              <span className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                {formatNumber(locale, tile.count)}
              </span>
            )}
            <span className="min-h-5 text-xs leading-5 whitespace-nowrap text-foreground-secondary">
              {tile.caption}
            </span>
          </button>
        );
      })}
    </div>
  );
}
