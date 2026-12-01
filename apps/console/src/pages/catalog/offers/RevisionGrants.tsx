import { DataTable } from '@/components/patterns/DataTable';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { useCatalogFormat } from '../catalog.format';
import type { CatalogAllocation, CatalogEntitlement, CatalogRevision } from '../catalog.types';

// What a revision gives: its entitlements and its allocations, side by side.
export function RevisionGrants({ revision }: { revision: CatalogRevision }) {
  const { t } = useI18n();
  const format = useCatalogFormat();

  const entitlementColumns: DataColumn<CatalogEntitlement>[] = [
    {
      id: 'key',
      header: t('offer.grants.key'),
      cell: (grant) => <span className="font-mono text-xs break-all">{grant.key}</span>,
    },
    {
      id: 'type',
      header: t('offerNew.entitlements.type'),
      cell: (grant) => t(`offerNew.entitlements.types.${grant.type}`),
    },
    {
      id: 'mode',
      header: t('offerNew.entitlements.mode'),
      cell: (grant) => t(`offerNew.entitlements.modes.${grant.mode}`),
    },
    {
      id: 'value',
      header: t('offerNew.entitlements.value'),
      numeric: true,
      cell: (grant) => <span className="font-medium">{format.entitlementValue(grant)}</span>,
    },
  ];
  const allocationColumns: DataColumn<CatalogAllocation>[] = [
    {
      id: 'unit',
      header: t('offer.grants.unit'),
      cell: (grant) => <span className="font-mono text-xs break-all">{grant.unit}</span>,
    },
    {
      id: 'amount',
      header: t('offerNew.allocations.amount'),
      numeric: true,
      cell: (grant) => <span className="font-medium">{format.number(grant.amount)}</span>,
    },
    {
      id: 'every',
      header: t('offer.grants.every'),
      cell: (grant) => t(`offerNew.allocations.cadences.${grant.cadence}`),
    },
    {
      id: 'expires',
      header: t('offer.grants.expires'),
      cell: (grant) => (
        <span className={grant.expiration ? undefined : 'text-muted-foreground'}>
          {format.expires(grant)}
        </span>
      ),
    },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section
        className="flex min-w-0 flex-col gap-2"
        aria-label={t('offerNew.entitlements.title')}
      >
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('offerNew.entitlements.title')}
        </h3>
        <DataTable
          columns={entitlementColumns}
          rows={revision.entitlements}
          rowKey={(grant) => grant.key}
          empty={{ title: t('offer.grants.noEntitlement') }}
        />
      </section>
      <section className="flex min-w-0 flex-col gap-2" aria-label={t('offerNew.allocations.title')}>
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('offerNew.allocations.title')}
        </h3>
        <DataTable
          columns={allocationColumns}
          rows={revision.allocations}
          rowKey={(grant) => `${grant.unit}:${grant.cadence}`}
          empty={{ title: t('offer.grants.noAllocation') }}
        />
      </section>
    </div>
  );
}
