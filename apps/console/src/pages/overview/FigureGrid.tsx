import { Card } from '@shadcnstack/react/components/card';
import { StatTile } from '@shadcnstack/react/components/stat-tile';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import type { Figure } from './overview.types';

// A group of figure cards, each with the list it counts behind « View all ».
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
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {figures.map((figure) => (
          <li key={figure.id}>
            <Card size="none" className="h-full">
              <div className="flex h-full items-start gap-3 p-4">
                <StatTile
                  className="flex-1"
                  size="sm"
                  label={t(`figures.labels.${figure.id}`)}
                  value={formatNumber(locale, figure.value)}
                  {...(figure.caption ? { caption: captionOf(figure) } : {})}
                />
                <Link
                  to={routePath(figure.route)}
                  className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  aria-label={`${t('overview.viewAll')}: ${t(`figures.labels.${figure.id}`)}`}
                >
                  {t('overview.viewAll')}
                  <ArrowRight className="size-3" aria-hidden="true" />
                </Link>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}
