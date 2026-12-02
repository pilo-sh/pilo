import { DataTable } from '@/components/patterns/DataTable';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { Code, InlineHeading, NoneLine } from '../CatalogParts';
import { useCatalogFormat } from '../catalog.format';
import type { CatalogAllocation, CatalogEntitlement, CatalogRevision } from '../catalog.types';

// What a revision gives: its entitlements and its allocations, side by side.
export function RevisionGrants({ revision }: { revision: CatalogRevision }) {
  const { t } = useI18n();
  const format = useCatalogFormat();

  const entitlementColumns: DataColumn<CatalogEntitlement>[] = [
    {
      id: 'key',
      header: t('product.grants.key'),
      cell: (grant) => <Code>{grant.key}</Code>,
    },
    {
      id: 'type',
      header: t('productNew.entitlements.type'),
      cell: (grant) => t(`productNew.entitlements.types.${grant.type}`),
    },
    {
      id: 'mode',
      header: t('productNew.entitlements.mode'),
      cell: (grant) => t(`productNew.entitlements.modes.${grant.mode}`),
    },
    {
      id: 'value',
      header: t('productNew.entitlements.value'),
      numeric: true,
      cell: (grant) => <span className="font-medium">{format.entitlementValue(grant)}</span>,
    },
  ];
  const allocationColumns: DataColumn<CatalogAllocation>[] = [
    {
      id: 'unit',
      header: t('product.grants.unit'),
      cell: (grant) => <Code>{grant.unit}</Code>,
    },
    {
      id: 'amount',
      header: t('productNew.allocations.amount'),
      numeric: true,
      cell: (grant) => <span className="font-medium">{format.number(grant.amount)}</span>,
    },
    {
      id: 'every',
      header: t('product.grants.every'),
      cell: (grant) => t(`productNew.allocations.cadences.${grant.cadence}`),
    },
    {
      id: 'expires',
      header: t('product.grants.expires'),
      cell: (grant) => (
        <span className={grant.expiration ? undefined : 'text-foreground-secondary'}>
          {format.expires(grant)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <section
        className="flex min-w-0 flex-col gap-2.5"
        aria-label={t('productNew.entitlements.title')}
      >
        <InlineHeading title={t('productNew.entitlements.title')} />
        {revision.entitlements.length ? (
          <DataTable
            columns={entitlementColumns}
            rows={revision.entitlements}
            rowKey={(grant) => grant.key}
            empty={{ title: t('product.grants.noEntitlement') }}
          />
        ) : (
          <NoneLine>{t('product.grants.noEntitlement')}</NoneLine>
        )}
      </section>
      <section
        className="flex min-w-0 flex-col gap-2.5"
        aria-label={t('productNew.allocations.title')}
      >
        <InlineHeading title={t('productNew.allocations.title')} />
        {revision.allocations.length ? (
          <DataTable
            columns={allocationColumns}
            rows={revision.allocations}
            rowKey={(grant) => `${grant.unit}:${grant.cadence}`}
            empty={{ title: t('product.grants.noAllocation') }}
          />
        ) : (
          <NoneLine>{t('product.grants.noAllocation')}</NoneLine>
        )}
      </section>
    </div>
  );
}
