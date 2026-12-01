import { Button } from '@shadcnstack/react/components/button';
import { Lock, Plus } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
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

  const entitlements = Object.entries(commerce.entitlements).toSorted(([a], [b]) =>
    a.localeCompare(b),
  );

  const subscriptionColumns: DataColumn<CustomerSubscription>[] = [
    {
      id: 'offer',
      header: t('organizationCommerce.columns.offer'),
      cell: (one) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{offerName(t, one.offer, one.quantity)}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {t('organizationCommerce.keyRevision', { key: one.offer.key, revision: one.revision })}
          </span>
          {one.pendingChange && (
            <span className="text-xs text-muted-foreground">
              {t('organizationCommerce.pendingChange', {
                name: offerName(t, one.pendingChange.offer, one.pendingChange.quantity),
                date: formatDate(locale, one.pendingChange.effectiveAt),
              })}
            </span>
          )}
        </div>
      ),
    },
    {
      id: 'price',
      header: t('organizationCommerce.columns.price'),
      cell: (one) => priceLabel(t, locale, one.price),
      className: 'whitespace-nowrap',
    },
    {
      id: 'period',
      header: t('organizationCommerce.columns.period'),
      cell: (one) => (
        <span className="text-muted-foreground">
          {periodLabel(locale, one.currentPeriod.start, one.currentPeriod.end)}
        </span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'status',
      header: t('organizationCommerce.columns.status'),
      cell: (one) => {
        const state = subscriptionState(one);
        return (
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={SUBSCRIPTION_STATE_TONES[state]}>
              {t(`organizationCommerce.status.${state}`, {
                date: formatDate(locale, one.endsAt),
              })}
            </StatusBadge>
            {one.management === 'BILLING' && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3" aria-hidden="true" />
                {t('organizationCommerce.billing')}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('organizationCommerce.columns.actions')}</span>,
      className: 'text-right whitespace-nowrap',
      cell: (one) =>
        one.management === 'BILLING' ? (
          <span className="text-xs text-muted-foreground">
            {t('organizationCommerce.managedByBilling')}
          </span>
        ) : canWrite ? (
          <span className="inline-flex gap-1">
            {one.status !== 'ended' && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={t('organizationCommerce.change.one', { name: one.offer.name })}
                onClick={() => onSheet({ mode: 'change', subscription: one })}
              >
                {t('organizationCommerce.change.action')}
              </Button>
            )}
            {cancellable(one) && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={t('organizationCommerce.cancel.one', { name: one.offer.name })}
                onClick={() => setCanceling(one)}
              >
                {t('organizationCommerce.cancel.action')}
              </Button>
            )}
          </span>
        ) : null,
    },
  ];

  const purchaseColumns: DataColumn<CustomerPurchase>[] = [
    {
      id: 'offer',
      header: t('organizationCommerce.columns.offer'),
      cell: (one) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{offerName(t, one.offer, one.quantity)}</span>
          <span className="text-xs text-muted-foreground">
            {formatDate(locale, one.purchasedAt)}
          </span>
        </div>
      ),
    },
    {
      id: 'price',
      header: t('organizationCommerce.columns.price'),
      cell: (one) => priceLabel(t, locale, one.price),
      className: 'whitespace-nowrap',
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
      id: 'actions',
      header: <span className="sr-only">{t('organizationCommerce.columns.actions')}</span>,
      className: 'text-right',
      cell: (one) =>
        one.status !== 'completed' ? null : one.management === 'BILLING' ? (
          <span className="text-xs text-muted-foreground">
            {t('sales.purchases.paidByProvider')}
          </span>
        ) : canWrite ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('organizationCommerce.refund.one', { name: one.offer.name })}
            onClick={() => setRefunding(one)}
          >
            {t('organizationCommerce.refund.action')}
          </Button>
        ) : null,
    },
  ];

  const allocationColumns: DataColumn<Allocation>[] = [
    {
      id: 'unit',
      header: t('organizationCommerce.columns.unit'),
      cell: (one) => <span className="font-mono text-xs">{one.unit}</span>,
    },
    {
      id: 'amount',
      header: t('organizationCommerce.columns.amount'),
      cell: (one) => <span className="font-medium">{formatNumber(locale, one.amount)}</span>,
      numeric: true,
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
        <span className="text-muted-foreground">{formatDate(locale, one.expiresAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <Section
        title={t('organizationCommerce.entitlements.title')}
        description={t('organizationCommerce.entitlements.lead')}
      >
        {entitlements.length ? (
          <dl className="grid overflow-hidden rounded-card border border-border bg-card sm:grid-cols-2 lg:grid-cols-3">
            {entitlements.map(([key, value]) => (
              <div
                key={key}
                className="-mt-px -ml-px flex items-center justify-between gap-3 border-t border-l border-border px-4 py-3"
              >
                <dt className="truncate font-mono text-xs text-muted-foreground">{key}</dt>
                <dd className="text-sm font-semibold tabular-nums">
                  {entitlementValue(t, locale, value)}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('organizationCommerce.entitlements.none')}
          </p>
        )}
      </Section>

      <Section title={t('organizationCommerce.subscriptions.title')}>
        <DataTable
          columns={subscriptionColumns}
          rows={commerce.subscriptions}
          rowKey={(one) => one.id}
          empty={{
            title: t('organizationCommerce.subscriptions.none'),
            description: t('customers.commerce.subscriptionsEmpty'),
            action: canWrite && (
              <Button variant="outline" onClick={() => onSheet({ mode: 'subscribe' })}>
                <Plus aria-hidden="true" />
                {t('customerOrganizations.subscribe')}
              </Button>
            ),
          }}
        />
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section
          title={t('organizationCommerce.purchases.title')}
          description={
            commerce.purchases.length ? t('organizationCommerce.refund.lead') : undefined
          }
        >
          <DataTable
            columns={purchaseColumns}
            rows={commerce.purchases}
            rowKey={(one) => one.id}
            empty={{
              title: t('organizationCommerce.purchases.none'),
              description: t('customers.commerce.purchasesEmpty'),
              action: canWrite && (
                <Button variant="outline" onClick={() => onSheet({ mode: 'purchase' })}>
                  {t('customerOrganizations.recordPurchase')}
                </Button>
              ),
            }}
          />
        </Section>

        <Section
          title={t('organizationCommerce.allocations.title')}
          description={t('customers.commerce.allocationsLead')}
        >
          <DataTable
            columns={allocationColumns}
            rows={commerce.allocations}
            rowKey={(one) => one.id}
            empty={{ title: t('organizationCommerce.allocations.none') }}
          />
        </Section>
      </div>

      <CancelSubscriptionDialog subscription={canceling} onClose={() => setCanceling(undefined)} />
      <RefundPurchaseDialog purchase={refunding} onClose={() => setRefunding(undefined)} />
    </div>
  );
}
