import { Card } from '@shadcnstack/react/components/card';
import { Progress } from '@shadcnstack/react/components/progress';
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { SETUP_PLACE_ROUTES } from './overview.constants';
import type { OverviewSources, SetupItem } from './overview.types';

// A running instance's setup: what is done, what is left (in bold), and the page that sets it.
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
    <Card asChild size="none">
      <section aria-labelledby="setup-title">
        <header className="flex flex-col gap-3 px-4 pt-3">
          <div className="flex items-center gap-2">
            <h2 id="setup-title" className="flex-1 text-sm font-semibold">
              {t('checklist.title')}
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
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
        <ul className="flex flex-col gap-3 p-4">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2.5">
              <span
                className={`flex size-4 shrink-0 items-center justify-center rounded-full ${
                  item.done ? 'bg-success text-background' : 'border border-border'
                }`}
              >
                {item.done && <Check className="size-3" aria-hidden="true" />}
              </span>
              <p
                className={`min-w-0 flex-1 text-sm ${item.done ? 'text-muted-foreground' : 'font-medium'}`}
              >
                {t(`checklist.items.${item.id}`)}
                <span className="sr-only">
                  {' '}
                  {item.done ? t('checklist.isDone') : t('checklist.isLeft')}
                </span>
              </p>
              <Link
                to={routePath(SETUP_PLACE_ROUTES[item.place])}
                className="shrink-0 text-right text-xs text-muted-foreground hover:text-foreground hover:underline"
                aria-label={t('checklist.open', { place: t(`checklist.places.${item.place}`) })}
              >
                {detail(item)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}
