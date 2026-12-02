import { Button } from '@shadcnstack/react/components/button';
import { Lock, Plus, Repeat, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { EmptyState } from '@/components/patterns/EmptyState';
import { Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { CancelSubscriptionDialog } from './CancelSubscriptionDialog';
import { CommerceSheet } from './CommerceSheet';
import { OrganizationFrame } from './OrganizationFrame';
import { RefundPurchaseDialog } from './RefundPurchaseDialog';
import { RowActions } from './RowActions';
import { SectionTable } from './SectionTable';
import { PURCHASE_STATUS_TONES, SUBSCRIPTION_STATE_TONES } from './customers.constants';
import {
  cancellable,
  entitlementValue,
  isNotFound,
  offerName,
  periodLabel,
  priceLabel,
  subscriptionState,
} from './customers.helpers';
import { useCommerce } from './customers.queries';
import type {
  Allocation,
  CommerceSheetState,
  CustomerPurchase,
  CustomerSubscription,
  EntitlementValue,
  OrganizationCommerce,
} from './customers.types';

// What an organization has, all offers combined: entitlements, subscriptions, purchases and the
// allocations in force. Owners and admins subscribe it, record a purchase, change and cancel the
// console's own subscriptions (billing manages paid ones) and refund purchases.
export function OrganizationCommercePage() {
  const { t } = useI18n();
  const id = useParams().organization ?? '';
  const commerce = useCommerce(id);
  const canWrite = useCan('write');
  const [sheet, setSheet] = useState<CommerceSheetState>();

  return (
    <OrganizationFrame
      id={id}
      error={isNotFound(commerce.error) ? commerce.error : undefined}
      actions={
        commerce.data &&
        canWrite && (
          <>
            <Button variant="outline" onClick={() => setSheet({ mode: 'purchase' })}>
              {t('customerOrganizations.recordPurchase')}
            </Button>
            <Button onClick={() => setSheet({ mode: 'subscribe' })}>
              <Plus aria-hidden="true" />
              {t('customerOrganizations.subscribe')}
            </Button>
          </>
        )
      }
    >
      <QueryState query={commerce}>
        {(data) => (
          <>
            <CommerceContent commerce={data} onSheet={setSheet} />
            {sheet && (
              <CommerceSheet
                key={`${sheet.mode}-${sheet.subscription?.id ?? ''}`}
                organizationId={id}
                commerce={data}
                initial={sheet}
                onClose={() => setSheet(undefined)}
              />
            )}
          </>
        )}
      </QueryState>
    </OrganizationFrame>
  );
}

function CommerceContent({
  commerce,
  onSheet,
}: {
  commerce: OrganizationCommerce;
  onSheet: (sheet: CommerceSheetState) => void;
}) {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const [canceling, setCanceling] = useState<CustomerSubscription>();
  const [refunding, setRefunding] = useState<CustomerPurchase>();

  const entitlements = Object.entries(commerce.entitlements)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({ key, value }));

  const subscriptionColumns: DataColumn<CustomerSubscription>[] = [
    {
      id: 'offer',
      header: t('organizationCommerce.columns.offer'),
      cell: (one) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium">{offerName(t, one.offer, one.quantity)}</span>
          <span className="font-mono text-xs text-foreground-secondary">
            {t('organizationCommerce.keyRevision', { key: one.offer.key, revision: one.revision })}
          </span>
          {one.pendingChange && (
            <span className="text-xs text-foreground-secondary">
              {t('organizationCommerce.pendingChange', {
                name: offerName(t, one.pendingChange.offer, one.pendingChange.quantity),
                date: formatDate(locale, one.pendingChange.effectiveAt),
              })}
            </span>
          )}
        </div>
      ),
      className: 'whitespace-normal',
    },
    {
      id: 'status',
      header: t('organizationCommerce.columns.status'),
      cell: (one) => {
        const state = subscriptionState(one);
        return (
          <StatusBadge tone={SUBSCRIPTION_STATE_TONES[state]}>
            {t(`organizationCommerce.status.${state}`, { date: formatDate(locale, one.endsAt) })}
          </StatusBadge>
        );
      },
    },
    {
      id: 'price',
      header: t('organizationCommerce.columns.price'),
      cell: (one) => priceLabel(t, locale, one.price),
      numeric: true,
    },
    {
      id: 'period',
      header: t('customers.commerce.renewsColumn'),
      cell: (one) => (
        <span className="text-foreground-secondary">
          {subscriptionState(one) === 'active'
            ? t('customers.commerce.renews', { date: formatDate(locale, one.currentPeriod.end) })
            : periodLabel(locale, one.currentPeriod.start, one.currentPeriod.end)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('organizationCommerce.columns.actions')}</span>,
      cell: (one) =>
        one.management === 'BILLING' ? (
          <span
            className="inline-flex items-center gap-1 text-[13px] text-foreground-secondary"
            title={t('organizationCommerce.managedByBilling')}
          >
            <Lock className="size-3.5" aria-hidden="true" />
            <span className="capitalize">{one.provider ?? t('organizationCommerce.billing')}</span>
            <span className="sr-only">{t('organizationCommerce.managedByBilling')}</span>
          </span>
        ) : (
          canWrite && (
            <RowActions
              label={t('customers.commerce.actions', { name: one.offer.name })}
              actions={[
                ...(one.status !== 'ended'
                  ? [
                      {
                        id: 'change',
                        label: t('organizationCommerce.change.action'),
                        onSelect: () => onSheet({ mode: 'change', subscription: one }),
                      },
                    ]
                  : []),
                ...(cancellable(one)
                  ? [
                      {
                        id: 'cancel',
                        label: t('organizationCommerce.cancel.action'),
                        onSelect: () => setCanceling(one),
                        destructive: true,
                      },
                    ]
                  : []),
              ]}
            />
          )
        ),
      className: 'w-0 text-right',
    },
  ];

  const purchaseColumns: DataColumn<CustomerPurchase>[] = [
    {
      id: 'offer',
      header: t('organizationCommerce.columns.offer'),
      cell: (one) => <span className="font-medium">{offerName(t, one.offer, one.quantity)}</span>,
    },
    {
      id: 'status',
      header: t('organizationCommerce.columns.status'),
      cell: (one) => (
        <StatusBadge tone={PURCHASE_STATUS_TONES[one.status]}>
          {t(`organizationCommerce.purchaseStatus.${one.status}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'price',
      header: t('organizationCommerce.columns.price'),
      cell: (one) => priceLabel(t, locale, one.price),
      numeric: true,
    },
    {
      id: 'date',
      header: t('customers.commerce.date'),
      cell: (one) => (
        <span className="text-foreground-secondary">{formatDate(locale, one.purchasedAt)}</span>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('organizationCommerce.columns.actions')}</span>,
      cell: (one) =>
        one.status !== 'completed' ? null : one.management === 'BILLING' ? (
          <span className="text-[13px] text-foreground-secondary">
            {t('sales.purchases.paidByProvider')}
          </span>
        ) : (
          canWrite && (
            <RowActions
              label={t('customers.commerce.actions', { name: one.offer.name })}
              actions={[
                {
                  id: 'refund',
                  label: t('organizationCommerce.refund.action'),
                  onSelect: () => setRefunding(one),
                  destructive: true,
                },
              ]}
            />
          )
        ),
      className: 'w-0 text-right',
    },
  ];

  const entitlementColumns: DataColumn<{ key: string; value: EntitlementValue }>[] = [
    {
      id: 'key',
      header: t('customers.commerce.entitlement'),
      cell: (row) => <span className="font-mono text-[13px]">{row.key}</span>,
    },
    {
      id: 'value',
      header: t('customers.commerce.value'),
      cell: (row) => <span className="font-medium">{entitlementValue(t, locale, row.value)}</span>,
      numeric: true,
    },
  ];

  const allocationColumns: DataColumn<Allocation>[] = [
    {
      id: 'unit',
      header: t('organizationCommerce.columns.unit'),
      cell: (one) => <span className="font-mono text-[13px]">{one.unit}</span>,
    },
    {
      id: 'why',
      header: t('organizationCommerce.columns.why'),
      cell: (one) => t(`organizationCommerce.reasons.${one.reason}`),
    },
    {
      id: 'expires',
      header: t('organizationCommerce.columns.expires'),
      cell: (one) => (
        <span className="text-foreground-secondary">{formatDate(locale, one.expiresAt)}</span>
      ),
    },
    {
      id: 'amount',
      header: t('organizationCommerce.columns.amount'),
      cell: (one) => <span className="font-medium">{formatNumber(locale, one.amount)}</span>,
      numeric: true,
    },
  ];

  const addButton = (label: string, onClick: () => void) =>
    canWrite && (
      <Button variant="outline" size="icon-sm" aria-label={label} title={label} onClick={onClick}>
        <Plus aria-hidden="true" />
      </Button>
    );

  return (
    <>
      <Section
        title={t('organizationCommerce.subscriptions.title')}
        actions={addButton(t('customerOrganizations.subscribe'), () =>
          onSheet({ mode: 'subscribe' }),
        )}
      >
        {commerce.subscriptions.length ? (
          <>
            <SectionTable
              label={t('organizationCommerce.subscriptions.title')}
              columns={subscriptionColumns}
              rows={commerce.subscriptions}
              rowKey={(one) => one.id}
            />
            <ResultCount count={commerce.subscriptions.length} />
          </>
        ) : (
          <EmptyState
            icon={Repeat}
            title={t('organizationCommerce.subscriptions.none')}
            description={t('customers.commerce.subscriptionsEmpty')}
            action={
              canWrite && (
                <Button onClick={() => onSheet({ mode: 'subscribe' })}>
                  <Plus aria-hidden="true" />
                  {t('customerOrganizations.subscribe')}
                </Button>
              )
            }
          />
        )}
      </Section>

      <Section
        title={t('organizationCommerce.purchases.title')}
        description={commerce.purchases.length ? t('organizationCommerce.refund.lead') : undefined}
        actions={addButton(t('customerOrganizations.recordPurchase'), () =>
          onSheet({ mode: 'purchase' }),
        )}
      >
        {commerce.purchases.length ? (
          <>
            <SectionTable
              label={t('organizationCommerce.purchases.title')}
              columns={purchaseColumns}
              rows={commerce.purchases}
              rowKey={(one) => one.id}
            />
            <ResultCount count={commerce.purchases.length} />
          </>
        ) : (
          <EmptyState
            icon={ShoppingBag}
            title={t('organizationCommerce.purchases.none')}
            description={t('customers.commerce.purchasesEmpty')}
            action={
              canWrite && (
                <Button variant="outline" onClick={() => onSheet({ mode: 'purchase' })}>
                  {t('customerOrganizations.recordPurchase')}
                </Button>
              )
            }
          />
        )}
      </Section>

      <Section
        title={t('organizationCommerce.entitlements.title')}
        description={t('organizationCommerce.entitlements.lead')}
      >
        {entitlements.length ? (
          <SectionTable
            label={t('organizationCommerce.entitlements.title')}
            columns={entitlementColumns}
            rows={entitlements}
            rowKey={(row) => row.key}
          />
        ) : (
          <p className="text-sm text-foreground-secondary">
            {t('organizationCommerce.entitlements.none')}
          </p>
        )}
      </Section>

      <Section
        title={t('organizationCommerce.allocations.title')}
        description={t('customers.commerce.allocationsLead')}
      >
        {commerce.allocations.length ? (
          <SectionTable
            label={t('organizationCommerce.allocations.title')}
            columns={allocationColumns}
            rows={commerce.allocations}
            rowKey={(one) => one.id}
          />
        ) : (
          <p className="text-sm text-foreground-secondary">
            {t('organizationCommerce.allocations.none')}
          </p>
        )}
      </Section>

      <CancelSubscriptionDialog subscription={canceling} onClose={() => setCanceling(undefined)} />
      <RefundPurchaseDialog purchase={refunding} onClose={() => setRefunding(undefined)} />
    </>
  );
}

// Under a section's table: how many rows it holds, as Stripe's « 1 result ».
function ResultCount({ count }: { count: number }) {
  const { t } = useI18n();
  return (
    <p className="text-[13px] text-foreground-secondary tabular-nums">
      {t('customers.commerce.results', count)}
    </p>
  );
}
