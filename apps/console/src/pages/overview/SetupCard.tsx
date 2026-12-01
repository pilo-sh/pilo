import { Progress } from '@shadcnstack/react/components/progress';
import { cn } from '@shadcnstack/react/lib/utils';
import { Check, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { SETUP_PLACE_ROUTES } from './overview.constants';
import type { OverviewSources, SetupItem } from './overview.types';

// A running instance's setup: what is done, what is left (in bold), and the page that sets it.
// Each row opens that page.
export function SetupCard({ items, sources }: { items: SetupItem[]; sources: OverviewSources }) {
  const { t, te } = useI18n();
  const done = items.filter((item) => item.done).length;
  const providerName = (id: string) => (te(`providers.${id}`) ? t(`providers.${id}`) : id);

  // Where an item is set, or what it is once done when that says more (the provider, the offers).
  function detail(item: SetupItem): string {
    const { provider, offers } = sources;
    if (item.id === 'payments' && item.done && provider?.provider && provider.mode) {
      return t('checklist.provider', {
        provider: providerName(provider.provider),
        mode: t(`checklist.modes.${provider.mode}`),
      });
    }
    if (item.id === 'firstOffer' && item.done && offers) {
      return t('checklist.offers', offers.length);
    }
    return t(`checklist.places.${item.place}`);
  }

  return (
    <section
      aria-labelledby="setup-title"
      className="overflow-hidden rounded-card border border-border"
    >
      <header className="flex flex-col gap-2.5 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 id="setup-title" className="flex-1 text-sm font-semibold">
            {t('checklist.title')}
          </h2>
          <p className="text-[13px] font-medium text-foreground-secondary tabular-nums">
            {t('checklist.progress', { done, total: items.length })}
          </p>
        </div>
        <Progress
          value={done}
          max={items.length}
          tone="success"
          size="sm"
          aria-label={t('checklist.title')}
        />
      </header>
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to={routePath(SETUP_PLACE_ROUTES[item.place])}
              className="group flex items-center gap-3 px-4 py-2.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span
                className={cn(
                  'flex size-[18px] shrink-0 items-center justify-center rounded-full',
                  item.done
                    ? 'bg-success text-background'
                    : 'border-[1.5px] border-dashed border-border-strong',
                )}
              >
                {item.done && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
              </span>
              <span
                className={cn(
                  'min-w-0 flex-1 text-sm',
                  item.done ? 'text-foreground-secondary' : 'font-medium text-foreground',
                )}
              >
                {t(`checklist.items.${item.id}`)}
                <span className="sr-only">
                  {' '}
                  {item.done ? t('checklist.isDone') : t('checklist.isLeft')}
                </span>
              </span>
              <span
                className={cn(
                  'shrink-0 text-right text-[13px]',
                  item.done
                    ? 'text-foreground-secondary'
                    : 'text-foreground-secondary group-hover:text-brand-text',
                )}
              >
                {detail(item)}
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
