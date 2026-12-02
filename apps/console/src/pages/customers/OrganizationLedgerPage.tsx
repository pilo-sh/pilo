import { cn } from '@shadcnstack/react/lib/utils';
import { useParams } from 'react-router';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { ArrowLeftRight } from 'lucide-react';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { Section } from '@/components/patterns/Page';
import { SKELETON_ROWS } from '@/components/patterns/patterns.constants';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime } from '@/lib/format';
import { OrganizationFrame } from './OrganizationFrame';
import { SectionTable } from './SectionTable';
import { LEDGER_KIND_TONES } from './customers.constants';
import { formatCredits, isNotFound } from './customers.helpers';
import { useLedger } from './customers.queries';
import type { LedgerEntry } from './customers.types';

// Every credit movement of an organization, most recent first: when, what kind, the signed amount,
// and the grant or usage event it comes from. Entries never change.
export function OrganizationLedgerPage() {
  const { t, locale } = useI18n();
  const id = useParams().organization ?? '';
  const ledger = useLedger(id);
  const rows = ledger.data?.pages.flatMap((page) => page.items);

  const columns: DataColumn<LedgerEntry>[] = [
    {
      id: 'date',
      header: t('organizationLedger.columns.date'),
      cell: (entry) => (
        <span className="text-foreground-secondary">{formatDateTime(locale, entry.createdAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'movement',
      header: t('organizationLedger.columns.movement'),
      cell: (entry) => (
        <StatusBadge tone={LEDGER_KIND_TONES[entry.kind]}>
          {t(`organizationLedger.kinds.${entry.kind}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'credits',
      header: t('organizationLedger.columns.credits'),
      cell: (entry) => (
        <span className={cn('font-medium', entry.credits > 0 && 'text-success-foreground')}>
          {formatCredits(locale, entry.credits, true)}
        </span>
      ),
      numeric: true,
      className: 'whitespace-nowrap',
    },
    {
      id: 'source',
      header: t('organizationLedger.columns.source'),
      cell: (entry) => {
        const source = entry.grantId
          ? t('organizationLedger.grant', { id: entry.grantId })
          : entry.usageEventId
            ? t('organizationLedger.event', { id: entry.usageEventId })
            : t('organizationLedger.none');
        return (
          <span
            className="block max-w-72 truncate font-mono text-xs text-foreground-secondary"
            title={entry.grantId ?? entry.usageEventId ?? undefined}
          >
            {source}
          </span>
        );
      },
    },
  ];

  return (
    <OrganizationFrame id={id} error={isNotFound(ledger.error) ? ledger.error : undefined}>
      <Section title={t('customers.ledger.title')} description={t('organizationLedger.lead')}>
        {ledger.isError && !rows ? (
          <ErrorAlert error={ledger.error} onRetry={() => void ledger.refetch()} />
        ) : !rows ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        ) : rows.length ? (
          <>
            <SectionTable
              label={t('customers.ledger.title')}
              columns={columns}
              rows={rows}
              rowKey={(entry) => entry.id}
            />
            {ledger.isFetchNextPageError && <ErrorAlert error={ledger.error} />}
            <LoadMore
              hasMore={ledger.hasNextPage}
              loading={ledger.isFetchingNextPage}
              onLoad={() => void ledger.fetchNextPage()}
              label={t('organizationLedger.older')}
            />
          </>
        ) : (
          <EmptyState
            icon={ArrowLeftRight}
            title={t('organizationLedger.empty')}
            description={t('customers.ledger.emptyHint')}
          />
        )}
      </Section>
    </OrganizationFrame>
  );
}
