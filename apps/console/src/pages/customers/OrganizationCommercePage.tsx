import { Button } from '@shadcnstack/react/components/button';
import { Lock, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import type { Translate } from '@/i18n/i18n.types';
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
import { useCommerce, useOrganization } from './customers.queries';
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
            <CommerceContent organizationId={id} commerce={data} onSheet={setSheet} />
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
  organizationId,
  commerce,
  onSheet,
}: {
  organizationId: string;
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
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex min-w-0 flex-col gap-8">
        <Section title={t('organizationCommerce.subscriptions.title')}>
          {commerce.subscriptions.length ? (
            <ItemList>
              {commerce.subscriptions.map((one) => (
                <SubscriptionItem
                  key={one.id}
                  subscription={one}
                  onChange={() => onSheet({ mode: 'change', subscription: one })}
                  onCancel={() => setCanceling(one)}
                />
              ))}
            </ItemList>
          ) : (
            <ListEmpty
              title={t('organizationCommerce.subscriptions.none')}
              description={t('customers.commerce.subscriptionsEmpty')}
              action={
                canWrite && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onSheet({ mode: 'subscribe' })}
                  >
                    <Plus aria-hidden="true" />
                    {t('customerOrganizations.subscribe')}
                  </Button>
                )
              }
            />
          )}
        </Section>

        <section className="flex flex-col gap-3">
          <h2 className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">
            {t('organizationCommerce.entitlements.title')}
            <span className="text-xs font-normal text-muted-foreground">
              {t('organizationCommerce.entitlements.lead')}
            </span>
          </h2>
          {entitlements.length ? (
            <dl className="flex flex-wrap gap-2">
              {entitlements.map(([key, value]) => (
                <div
                  key={key}
                  className="inline-flex items-center gap-2 rounded-control border border-border bg-card px-2.5 py-1.5"
                >
                  <dt className="font-mono text-xs text-muted-foreground">{key}</dt>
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
        </section>

        <Section
          title={t('organizationCommerce.purchases.title')}
          description={
            commerce.purchases.length ? t('organizationCommerce.refund.lead') : undefined
          }
        >
          {commerce.purchases.length ? (
            <ItemList>
              {commerce.purchases.map((one) => (
                <PurchaseItem key={one.id} purchase={one} onRefund={() => setRefunding(one)} />
              ))}
            </ItemList>
          ) : (
            <ListEmpty
              title={t('organizationCommerce.purchases.none')}
              description={t('customers.commerce.purchasesEmpty')}
              action={
                canWrite && (
                  <Button variant="outline" size="sm" onClick={() => onSheet({ mode: 'purchase' })}>
                    {t('customerOrganizations.recordPurchase')}
                  </Button>
                )
              }
            />
          )}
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

      <OrganizationDetails organizationId={organizationId} commerce={commerce} />

      <CancelSubscriptionDialog subscription={canceling} onClose={() => setCanceling(undefined)} />
      <RefundPurchaseDialog purchase={refunding} onClose={() => setRefunding(undefined)} />
    </div>
  );
}

// Rows in one bordered card, hairlines between them.
function ItemList({ children }: { children: ReactNode }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
      {children}
    </ul>
  );
}

function ListEmpty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed border-border px-4 py-4">
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

// A subscription: offer, key and revision (and a scheduled change) on the left; price, when it
// renews or ends, its state, and the console's actions on the right. Billing manages paid ones.
function SubscriptionItem({
  subscription: one,
  onChange,
  onCancel,
}: {
  subscription: CustomerSubscription;
  onChange: () => void;
  onCancel: () => void;
}) {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const state = subscriptionState(one);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{offerName(t, one.offer, one.quantity)}</span>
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
      <div className="flex flex-col items-end gap-0.5 text-right">
        <span className="text-sm tabular-nums">{priceLabel(t, locale, one.price)}</span>
        <span className="text-xs text-muted-foreground">
          {state === 'active'
            ? t('customers.commerce.renews', { date: formatDate(locale, one.currentPeriod.end) })
            : periodLabel(locale, one.currentPeriod.start, one.currentPeriod.end)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <StatusBadge tone={SUBSCRIPTION_STATE_TONES[state]}>
          {t(`organizationCommerce.status.${state}`, { date: formatDate(locale, one.endsAt) })}
        </StatusBadge>
        {one.management === 'BILLING' ? (
          <span
            className="inline-flex items-center gap-1 text-xs text-muted-foreground"
            title={t('organizationCommerce.managedByBilling')}
          >
            <Lock className="size-3" aria-hidden="true" />
            <span className="capitalize">{one.provider ?? t('organizationCommerce.billing')}</span>
            <span className="sr-only">{t('organizationCommerce.managedByBilling')}</span>
          </span>
        ) : (
          canWrite && (
            <span className="inline-flex gap-1">
              {one.status !== 'ended' && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('organizationCommerce.change.one', { name: one.offer.name })}
                  onClick={onChange}
                >
                  {t('organizationCommerce.change.action')}
                </Button>
              )}
              {cancellable(one) && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('organizationCommerce.cancel.one', { name: one.offer.name })}
                  onClick={onCancel}
                >
                  {t('organizationCommerce.cancel.action')}
                </Button>
              )}
            </span>
          )
        )}
      </div>
    </li>
  );
}

// A one-time purchase: offer and day, price, state, and its refund (in the console, or at the
// provider for a paid one).
function PurchaseItem({
  purchase: one,
  onRefund,
}: {
  purchase: CustomerPurchase;
  onRefund: () => void;
}) {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{offerName(t, one.offer, one.quantity)}</span>
        <span className="text-xs text-muted-foreground">{formatDate(locale, one.purchasedAt)}</span>
      </div>
      <span className="text-sm tabular-nums">{priceLabel(t, locale, one.price)}</span>
      <div className="flex items-center gap-2">
        <StatusBadge tone={PURCHASE_STATUS_TONES[one.status]}>
          {t(`organizationCommerce.purchaseStatus.${one.status}`)}
        </StatusBadge>
        {one.status !== 'completed' ? null : one.management === 'BILLING' ? (
          <span className="text-xs text-muted-foreground">
            {t('sales.purchases.paidByProvider')}
          </span>
        ) : (
          canWrite && (
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('organizationCommerce.refund.one', { name: one.offer.name })}
              onClick={onRefund}
            >
              {t('organizationCommerce.refund.action')}
            </Button>
          )
        )}
      </div>
    </li>
  );
}

// The side column: what identifies the organization.
function OrganizationDetails({
  organizationId,
  commerce,
}: {
  organizationId: string;
  commerce: OrganizationCommerce;
}) {
  const { t, locale } = useI18n();
  const organization = useOrganization(organizationId).data;
  const primary = commerce.primaryOffer;
  const rows: { label: string; value: ReactNode }[] = [
    {
      label: t('customers.organization.details.id'),
      value: <span className="font-mono text-xs break-all">{organizationId}</span>,
    },
    ...(organization
      ? [
          {
            label: t('customers.organization.details.owner'),
            value: organization.owner?.email ?? t('customerOrganizations.noOwner'),
          },
          {
            label: t('customers.organization.details.kind'),
            value: t(`customers.organizations.kind.${organization.kind}`),
          },
        ]
      : []),
    ...providerRow(t, commerce),
    {
      label: t('customerOrganizations.primaryOffer'),
      value: primary
        ? t(`customerOrganizations.primaryOrigin.${primary.origin}`, {
            name: primary.name,
            revision: primary.revision,
          })
        : t('customerOrganizations.noPrimaryOffer'),
    },
    ...(organization
      ? [
          {
            label: t('customers.organization.details.created'),
            value: formatDate(locale, organization.createdAt),
          },
        ]
      : []),
  ];
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{t('customers.organization.details.title')}</h2>
      <dl className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-col gap-0.5 px-4 py-3">
            <dt className="text-xs text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 text-sm break-words">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// The payment provider in the details, when a subscription is paid through one.
function providerRow(t: Translate, commerce: OrganizationCommerce) {
  const providers = [
    ...new Set(commerce.subscriptions.flatMap((one) => (one.provider ? [one.provider] : []))),
  ];
  return providers.length
    ? [
        {
          label: t('customers.organization.details.provider'),
          value: <span className="capitalize">{providers.join(', ')}</span>,
        },
      ]
    : [];
}
