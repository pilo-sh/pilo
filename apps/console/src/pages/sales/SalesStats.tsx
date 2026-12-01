import { StatTile } from '@shadcnstack/react/components/stat-tile';
import { cn } from '@shadcnstack/react/lib/utils';
import type { SalesStat } from './sales.types';

// The figures above a sales list, joined in one hairline strip: one cell per figure, a line
// between them (the 1px gap over the border colour), two per row on a phone.
export function SalesStats({
  stats,
  className,
}: {
  stats: readonly SalesStat[];
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid gap-px overflow-hidden rounded-card border border-border bg-border',
        className,
      )}
    >
      {stats.map((stat) => (
        <StatTile
          key={stat.id}
          size="sm"
          className="bg-card px-4 py-3.5 [&_[data-slot=stat-tile-label]]:text-xs [&_[data-slot=stat-tile-label]]:font-medium"
          label={stat.label}
          value={stat.value}
          {...(stat.caption ? { caption: stat.caption } : {})}
        />
      ))}
    </div>
  );
}
