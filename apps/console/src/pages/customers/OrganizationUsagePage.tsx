import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Activity, Gauge } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { Section } from '@/components/patterns/Page';
import { SKELETON_ROWS } from '@/components/patterns/patterns.constants';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useMeters } from '@/pages/usage/usage.queries';
import { OrganizationFrame } from './OrganizationFrame';
import { SectionEmpty } from './SectionEmpty';
import { SectionTable } from './SectionTable';
import { formatCredits, isNotFound, periodLabel, usageSpan } from './customers.helpers';
import { useCredits, useOrganizationUsage, useOrganizationUsageEvents } from './customers.queries';
import type { OrganizationUsageEvent, UsageSpan, UsageTotal } from './customers.types';

// What an organization consumed (#534): per meter over its current credit period (the last days
// without one), the costliest first; then its usage events, most recent first, as their sources
// sent them.
export function OrganizationUsagePage() {
  const id = useParams().organization ?? '';
  const credits = useCredits(id);
  const events = useOrganizationUsageEvents(id);
  // Read once, so the fallback span stays the same while the page is open.
  const [now] = useState(() => Date.now());
  const span = useMemo(
    () =>
      credits.data
        ? usageSpan(credits.data.period, now)
        : credits.isError
          ? usageSpan(null, now)
          : undefined,
    [credits.data, credits.isError, now],
  );
  const notFound = [credits.error, events.error].find(isNotFound);
  return (
    <OrganizationFrame id={id} error={notFound ?? undefined}>
      <UsageTotals id={id} span={span} />
      <UsageEvents events={events} />
    </OrganizationFrame>
  );
}

function UsageTotals({ id, span }: { id: string; span: UsageSpan | undefined }) {
  const { t, locale } = useI18n();
  const usage = useOrganizationUsage(id, span);
  const units = new Map(useMeters().data?.map((meter) => [meter.key, meter.unit]));
  const rows = usage.data
    ? usage.data.toSorted((a, b) => b.credits - a.credits || b.quantity - a.quantity)
    : undefined;
  const columns: DataColumn<UsageTotal>[] = [
    {
      id: 'meter',
      header: t('organizationUsage.columns.meter'),
      cell: (row) => <span className="font-mono text-xs">{row.key}</span>,
    },
    {
      id: 'quantity',
      header: t('organizationUsage.columns.quantity'),
      cell: (row) => (
        <span className="whitespace-nowrap">
          {formatNumber(locale, row.quantity)}
          {units.get(row.key) && (
            <span className="text-foreground-secondary"> {units.get(row.key)}</span>
          )}
        </span>
      ),
      numeric: true,
    },
    {
      id: 'lines',
      header: t('organizationUsage.columns.lines'),
      cell: (row) => (
        <span className="text-foreground-secondary">{formatNumber(locale, row.lines)}</span>
      ),
      numeric: true,
    },
    {
      id: 'credits',
      header: t('organizationUsage.columns.credits'),
      cell: (row) => <span className="font-medium">{formatCredits(locale, row.credits)}</span>,
      numeric: true,
    },
  ];
  return (
    <Section
      title={t('organizationUsage.totals.title')}
      description={
        span &&
        (span.fallback
          ? t('organizationUsage.totals.fallback')
          : t('organizationUsage.totals.period', {
              period: periodLabel(locale, span.from, span.to),
            }))
      }
    >
      {usage.isError ? (
        <ErrorAlert error={usage.error} onRetry={() => void usage.refetch()} />
      ) : !rows ? (
        <Loading />
      ) : rows.length ? (
        <SectionTable
          label={t('organizationUsage.totals.title')}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.key}
        />
      ) : (
        <SectionEmpty
          icon={Gauge}
          title={t('organizationUsage.totals.empty')}
          description={t('organizationUsage.totals.emptyHint')}
        />
      )}
    </Section>
  );
}

function UsageEvents({ events }: { events: ReturnType<typeof useOrganizationUsageEvents> }) {
  const { t, locale } = useI18n();
  const rows = events.data?.pages.flatMap((page) => page.items);
  const columns: DataColumn<OrganizationUsageEvent>[] = [
    {
      id: 'date',
      header: t('organizationUsage.columns.date'),
      cell: (event) => (
        <span className="text-foreground-secondary" title={event.eventId}>
          {formatDateTime(locale, event.occurredAt)}
        </span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'items',
      header: t('organizationUsage.columns.items'),
      cell: (event) => (
        <span className="block max-w-80 truncate text-xs">
          {event.items
            .map((item) => `${item.meter} × ${formatNumber(locale, item.quantity)}`)
            .join(' · ')}
        </span>
      ),
    },
    {
      id: 'source',
      header: t('organizationUsage.columns.source'),
      cell: (event) => (
        <span className="font-mono text-xs text-foreground-secondary">
          {event.projectId ? `${event.source} · ${event.projectId}` : event.source}
        </span>
      ),
    },
    {
      id: 'credits',
      header: t('organizationUsage.columns.credits'),
      cell: (event) => <span className="font-medium">{formatCredits(locale, event.credits)}</span>,
      numeric: true,
      className: 'whitespace-nowrap',
    },
  ];
  return (
    <Section
      title={t('organizationUsage.events.title')}
      description={t('organizationUsage.events.lead')}
    >
      {events.isError && !rows ? (
        <ErrorAlert error={events.error} onRetry={() => void events.refetch()} />
      ) : !rows ? (
        <Loading />
      ) : rows.length ? (
        <>
          <SectionTable
            label={t('organizationUsage.events.title')}
            columns={columns}
            rows={rows}
            rowKey={(event) => event.id}
          />
          {events.isFetchNextPageError && <ErrorAlert error={events.error} />}
          <LoadMore
            hasMore={events.hasNextPage}
            loading={events.isFetchingNextPage}
            onLoad={() => void events.fetchNextPage()}
            label={t('organizationUsage.events.older')}
          />
        </>
      ) : (
        <SectionEmpty
          icon={Activity}
          title={t('organizationUsage.events.empty')}
          description={t('organizationUsage.events.emptyHint')}
        />
      )}
    </Section>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
    </div>
  );
}
