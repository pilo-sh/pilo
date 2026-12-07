import { Button } from '@shadcnstack/react/components/button';
import { Plus, TicketPercent } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { NameCell, StatusCards } from '../CatalogParts';
import { DiscountSheet } from './DiscountSheet';
import { DiscountStatusBadge, RedemptionsCell, useDiscountLabels } from './DiscountParts';
import { useDiscounts } from './discounts.queries';
import { activeCodeCount, filterDiscounts } from './discounts.rules';
import { DISCOUNT_FILTERS } from './discounts.constants';
import type { Discount, DiscountFilter } from './discounts.types';

// The discounts (ADR-017): what each takes off and for how long, the products it applies to, its
// active promotion codes, its expiry and status, with the active ones first. A row opens its page,
// where its codes are managed. `creating`: the new discount's sheet is open over the list.
export function DiscountsPage({ creating }: { creating?: boolean }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const labels = useDiscountLabels();
  const discounts = useDiscounts();
  const [filter, setFilter] = useState<DiscountFilter>('ACTIVE');
  const all = discounts.data ?? [];
  const rows = discounts.data ? filterDiscounts(all, filter) : undefined;

  const add = can ? (
    <Button asChild>
      <Link to={routePath('discountNew')}>
        <Plus aria-hidden="true" />
        {t('discounts.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<Discount>[] = [
    {
      id: 'discount',
      header: t('discounts.columns.discount'),
      cell: (one) => (
        <NameCell
          icon={TicketPercent}
          name={one.name}
          meta={
            <span className="truncate">
              {labels.value(one)} · {labels.duration(one)}
            </span>
          }
        />
      ),
    },
    {
      id: 'products',
      header: t('discounts.columns.products'),
      className: 'hidden md:table-cell',
      cell: (one) => <span className="text-foreground-secondary">{labels.products(one)}</span>,
    },
    {
      id: 'codes',
      header: t('discounts.columns.codes'),
      numeric: true,
      cell: (one) => (
        <span className="tabular-nums">{formatNumber(locale, activeCodeCount(one))}</span>
      ),
    },
    {
      id: 'redemptions',
      header: t('discounts.columns.redemptions'),
      numeric: true,
      cell: (one) => <RedemptionsCell redemptions={one.redemptions} max={one.maxRedemptions} />,
    },
    {
      id: 'expires',
      header: t('discounts.columns.expires'),
      className: 'hidden sm:table-cell',
      cell: (one) => (
        <span className="whitespace-nowrap text-foreground-secondary tabular-nums">
          {labels.expiry(one.expiresAt)}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('discounts.columns.status'),
      cell: (one) => <DiscountStatusBadge status={one.status} expiresAt={one.expiresAt} />,
    },
  ];

  return (
    <Page
      title={t('discounts.title')}
      description={t('discounts.lead')}
      actions={all.length ? add : undefined}
    >
      {discounts.isError ? (
        <ErrorAlert error={discounts.error} onRetry={() => void discounts.refetch()} />
      ) : discounts.data?.length === 0 ? (
        <EmptyState
          icon={TicketPercent}
          title={t('discounts.empty.title')}
          description={t('discounts.empty.lead')}
          action={add}
        />
      ) : (
        <>
          {discounts.data && (
            <StatusCards
              label={t('discounts.statusFilter')}
              value={filter}
              onChange={setFilter}
              items={DISCOUNT_FILTERS.map((value) => ({
                value,
                label: t(`discounts.filters.${value}`),
                count: filterDiscounts(all, value).length,
              }))}
            />
          )}
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(one) => one.id}
            rowHref={(one) => routePath('discount', { discount: one.id })}
            loading={discounts.isPending}
            empty={{
              title: t('discounts.empty.filteredTitle'),
              description: t('discounts.empty.filteredLead'),
            }}
          />
        </>
      )}
      <DiscountSheet
        key={String(creating)}
        open={can && Boolean(creating)}
        onClose={() => void navigate(routePath('discounts'))}
        onCreated={(created) =>
          void navigate(routePath('discount', { discount: created.id }), { replace: true })
        }
      />
    </Page>
  );
}
