import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import type { Figure } from './overview.types';

// A group of figures in one hairline strip; each cell opens the list it counts.
export function FigureGrid({ title, figures }: { title: string; figures: Figure[] }) {
  const { t, locale } = useI18n();
  const captionOf = ({ caption }: Figure) => {
    if (!caption) return undefined;
    return caption.count === undefined
      ? t(caption.key, caption.params)
      : t(caption.key, caption.count, caption.params);
  };
  return (
    <Section title={title}>
      {/* Each cell draws its right and bottom hairline; the frame clips the outer ones, so a
          last row that is not full leaves no grey hole. */}
      <div className="overflow-hidden rounded-card border border-border">
        <ul className="-me-px -mb-px grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          {figures.map((figure) => {
            const label = t(`figures.labels.${figure.id}`);
            const caption = captionOf(figure);
            return (
              <li key={figure.id} className="border-e border-b border-border">
                <Link
                  to={routePath(figure.route)}
                  className="group flex h-full flex-col gap-1 px-4 py-3.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-foreground-secondary">
                    {label}
                    <ArrowUpRight
                      className="size-3.5 text-muted-foreground transition-colors group-hover:text-brand-text"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                    {formatNumber(locale, figure.value)}
                  </span>
                  {caption && (
                    <span className="text-[13px] text-foreground-secondary">{caption}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </Section>
  );
}
