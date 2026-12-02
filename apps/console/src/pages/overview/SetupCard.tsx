import { Progress } from '@shadcnstack/react/components/progress';
import { cn } from '@shadcnstack/react/lib/utils';
import { Check, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { BrandMark } from '@/components/patterns/BrandMark';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { SETUP_PLACE_ROUTES } from './overview.constants';
import type { OverviewSources, SetupItem } from './overview.types';

// A running instance's setup, as a checklist: what is done, what is left (in bold), and the page
// that sets it; the payment provider shows with its logo once the API names it. Each row opens
// its page.
export function SetupCard({ items, sources }: { items: SetupItem[]; sources: OverviewSources }) {
  const { t, te } = useI18n();
  const done = items.filter((item) => item.done).length;
  const providerName = (id: string) => (te(`providers.${id}`) ? t(`providers.${id}`) : id);
  const providerId = sources.provider?.provider ?? null;

  // Where an item is set, or what it is once done when that says more (the provider, the products).
  function detail(item: SetupItem): string {
    const { provider, products } = sources;
    if (item.id === 'payments' && item.done && provider?.provider && provider.mode) {
      return t('checklist.provider', {
        provider: providerName(provider.provider),
        mode: t(`checklist.modes.${provider.mode}`),
      });
    }
    if (item.id === 'firstProduct' && item.done && products) {
      return t('checklist.products', products.length);
    }
    return t(`checklist.places.${item.place}`);
  }

  const progress = (
    <div className="flex items-center gap-3">
      <p className="text-[13px] font-medium whitespace-nowrap text-foreground-secondary tabular-nums">
        {t('checklist.progress', { done, total: items.length })}
      </p>
      <Progress
        value={done}
        max={items.length}
        tone="success"
        size="sm"
        className="hidden w-24 sm:block"
        aria-label={t('checklist.title')}
      />
    </div>
  );

  return (
    <Section title={t('checklist.title')} actions={progress}>
      <ul className="divide-y divide-border overflow-hidden rounded-card border border-border">
        {items.map((item) => {
          const brand = item.id === 'payments' && providerId ? providerId : null;
          return (
            <li key={item.id}>
              <Link
                to={routePath(SETUP_PLACE_ROUTES[item.place])}
                className="group flex min-h-12 items-center gap-3 px-4 py-2.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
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
                    'hidden shrink-0 items-center gap-2 text-right text-[13px] text-foreground-secondary sm:inline-flex',
                    !item.done && 'group-hover:text-brand-text',
                  )}
                >
                  {brand && <BrandMark id={brand} name={providerName(brand)} size="sm" />}
                  {detail(item)}
                </span>
                {brand && (
                  <BrandMark
                    id={brand}
                    name={providerName(brand)}
                    size="sm"
                    className="sm:hidden"
                  />
                )}
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
