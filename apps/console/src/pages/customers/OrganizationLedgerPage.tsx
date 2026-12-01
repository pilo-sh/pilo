import { Button } from '@shadcnstack/react/components/button';
import { cn } from '@shadcnstack/react/lib/utils';
import { useParams } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime } from '@/lib/format';
import { OrganizationFrame } from './OrganizationFrame';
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
        <span className="text-muted-foreground">{formatDateTime(locale, entry.createdAt)}</span>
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
            className="block max-w-80 truncate font-mono text-xs text-muted-foreground"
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
      <p className="text-sm text-muted-foreground">{t('organizationLedger.lead')}</p>
      {ledger.isError && !rows ? (
        <ErrorAlert error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(entry) => entry.id}
            loading={ledger.isPending}
            empty={{
              title: t('organizationLedger.empty'),
              description: t('customers.ledger.emptyHint'),
            }}
          />
          {ledger.isFetchNextPageError && <ErrorAlert error={ledger.error} />}
          {ledger.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                disabled={ledger.isFetchingNextPage}
                onClick={() => void ledger.fetchNextPage()}
              >
                {ledger.isFetchingNextPage ? t('patterns.loading') : t('organizationLedger.older')}
              </Button>
            </div>
          )}
        </>
      )}
    </OrganizationFrame>
  );
}
