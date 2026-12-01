import { Button } from '@shadcnstack/react/components/button';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { RefreshCw } from 'lucide-react';
import { Page } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { AttentionCard } from './AttentionCard';
import { FigureGrid } from './FigureGrid';
import { HealthLine } from './HealthLine';
import { useInstanceHealth, useOverviewRefresh, useOverviewSources } from './overview.queries';
import {
  attentionItems,
  catalogFigures,
  instanceReady,
  readySteps,
  salesFigures,
  setupItems,
} from './overview.rules';
import type { OverviewSources } from './overview.types';
import { ReadyCard } from './ReadyCard';
import { SetupCard } from './SetupCard';

// The instance at a glance, from the admin API's own reads (no summary endpoint). A new instance
// sees its steps until it has an offer and an API key; a running one sees what needs attention,
// its figures and its setup. A block whose reads the admin's role cannot make is not shown.
export function OverviewPage() {
  const { t, locale } = useI18n();
  const sources = useOverviewSources();
  const health = useInstanceHealth();
  const { refresh, refreshing } = useOverviewRefresh();

  const checked = health.checkedAt
    ? t('status.checked', {
        at: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(health.checkedAt),
      })
    : undefined;

  const actions = (
    <>
      {checked && <p className="text-xs text-muted-foreground">{checked}</p>}
      <Button size="sm" variant="outline" disabled={refreshing} onClick={refresh}>
        <RefreshCw className={refreshing ? 'animate-spin' : undefined} aria-hidden="true" />
        {t('overview.refresh')}
      </Button>
    </>
  );

  return (
    <Page title={t('overview.title')} description={t('overview.lead')} actions={actions}>
      <HealthLine health={health} />
      {sources ? (
        <OverviewBody sources={sources} />
      ) : (
        <OverviewLoading label={t('overview.loading')} />
      )}
    </Page>
  );
}

function OverviewBody({ sources }: { sources: OverviewSources }) {
  const { t } = useI18n();
  const steps = readySteps(sources);
  if (!instanceReady(steps)) return <ReadyCard steps={steps} />;

  const attention = attentionItems(sources);
  const sales = salesFigures(sources);
  const catalog = catalogFigures(sources);
  const setup = setupItems(sources);
  return (
    <>
      {attention.length > 0 && <AttentionCard items={attention} />}
      {sales.length > 0 && <FigureGrid title={t('overview.sales')} figures={sales} />}
      {catalog.length > 0 && <FigureGrid title={t('overview.catalog')} figures={catalog} />}
      {setup.length > 0 && <SetupCard items={setup} sources={sources} />}
      <p className="text-xs text-muted-foreground">{t('overview.note')}</p>
    </>
  );
}

function OverviewLoading({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label={label}>
      <Skeleton className="h-28 w-full" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}
