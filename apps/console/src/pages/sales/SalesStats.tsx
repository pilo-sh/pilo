import { cn } from '@shadcnstack/react/lib/utils';
import { SALES_TONE_DOTS } from './sales.constants';
import type { SalesStat } from './sales.types';

// The figures above a sales list, joined in one hairline strip: per figure its label (with the
// dot of its status's tone), the count large, and the caption. Each cell draws its right and
// bottom hairline and the frame clips the outer ones, so a short last row leaves no grey hole.
export function SalesStats({
  stats,
  className,
}: {
  stats: readonly SalesStat[];
  className?: string;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-border">
      <dl className={cn('-me-px -mb-px grid', className)}>
        {stats.map((stat) => (
          <div
            key={stat.id}
            className="flex flex-col gap-1 border-e border-b border-border px-4 py-3.5"
          >
            <dt className="flex items-center gap-2 text-[13px] font-medium text-foreground-secondary">
              {stat.tone && (
                <span
                  className={cn('size-2 shrink-0 rounded-full', SALES_TONE_DOTS[stat.tone])}
                  aria-hidden="true"
                />
              )}
              {stat.label}
            </dt>
            <dd className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {stat.value}
            </dd>
            {stat.caption && (
              <dd className="text-[13px] text-foreground-secondary">{stat.caption}</dd>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}
