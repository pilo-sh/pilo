import { Button } from '@shadcnstack/react/components/button';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { ChevronRight, Layers, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { ListToolbar } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { EmptyState } from '@/components/patterns/EmptyState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { KeyText, NameCell, StatusCards } from '../CatalogParts';
import {
  ALL_GROUPS,
  ALL_KINDS,
  INITIAL_OFFER_FILTERS,
  NO_GROUP,
  OFFER_KIND_ICONS,
  OFFER_KINDS,
  OFFER_STATUS_FILTERS,
} from '../catalog.constants';
import { useGroups, useOffers } from '../catalog.queries';
import { filterOffers, offerPricing, offerStatusCounts } from '../catalog.rules';
import { useCatalogFormat } from '../catalog.format';
import type { CatalogOffer, OfferFilters } from '../catalog.types';
import { OfferSheet } from './OfferSheet';

// What customers can buy: each offer with its kind, group, current revision, active prices,
// translations and status, filtered by name or key, kind, group and status. The API answers the
// whole catalog at once, so the filters apply here. `creating`: the New offer sheet is open over
// the list (its own address), for owners and admins.
export function OffersPage({ creating = false }: { creating?: boolean }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const offers = useOffers();
  const groups = useGroups();
  const [filters, setFilters] = useState<OfferFilters>(INITIAL_OFFER_FILTERS);
  const shown = useMemo(() => filterOffers(offers.data ?? [], filters), [offers.data, filters]);
  const set = (patch: Partial<OfferFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const groupName = (key: string) => groups.data?.find((one) => one.key === key)?.name ?? key;
  const hasOffers = Boolean(offers.data?.length);
  const counts = useMemo(() => offerStatusCounts(offers.data ?? []), [offers.data]);

  const add = can ? (
    <Button asChild>
      <Link to={routePath('offerNew')}>
        <Plus aria-hidden="true" />
        {t('offers.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<CatalogOffer>[] = [
    {
      id: 'offer',
      header: t('offers.offer'),
      cell: (offer) => (
        <NameCell
          icon={OFFER_KIND_ICONS[offer.kind]}
          name={
            <>
              <Link
                to={routePath('offer', { offer: offer.key })}
                className="hover:underline"
                aria-label={t('offers.openNamed', { name: offer.name })}
              >
                {offer.name}
              </Link>
              {!offer.active && <StatusBadge tone="neutral">{t('offers.inactive')}</StatusBadge>}
            </>
          }
          meta={
            <>
              <KeyText>{offer.key}</KeyText>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{t(`offers.kinds.${offer.kind}`)}</span>
            </>
          }
        />
      ),
    },
    {
      id: 'pricing',
      header: t('offers.pricing'),
      className: 'whitespace-nowrap',
      cell: (offer) => <PricingCell offer={offer} />,
    },
    {
      id: 'group',
      header: t('offers.group'),
      className: 'hidden md:table-cell',
      cell: (offer) =>
        offer.group ? (
          <span title={offer.group}>{groupName(offer.group)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'revision',
      header: t('offers.revisionShort'),
      className: 'hidden lg:table-cell whitespace-nowrap tabular-nums',
      cell: (offer) => t('offers.revisionNumber', { number: offer.currentRevision }),
    },
    {
      id: 'created',
      header: t('offers.created'),
      className: 'hidden sm:table-cell whitespace-nowrap tabular-nums text-foreground-secondary',
      cell: (offer) => formatDate(locale, offer.createdAt),
    },
    {
      id: 'updated',
      header: t('offers.updated'),
      className: 'hidden lg:table-cell whitespace-nowrap tabular-nums text-foreground-secondary',
      cell: (offer) => formatDate(locale, offer.updatedAt ?? offer.createdAt),
    },
    {
      id: 'open',
      header: null,
      className: 'w-8 text-right',
      cell: () => (
        <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
      ),
    },
  ];

  return (
    <Page title={t('offers.title')} description={t('offers.lead')} actions={hasOffers && add}>
      {offers.isError ? (
        <ErrorAlert error={offers.error} onRetry={() => void offers.refetch()} />
      ) : offers.data && !hasOffers ? (
        <EmptyState
          icon={Layers}
          title={t('offers.empty.title')}
          description={t('offers.empty.lead')}
          action={add}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {offers.isPending && (
            <div className="grid grid-cols-3 gap-2 sm:gap-3" aria-hidden="true">
              {OFFER_STATUS_FILTERS.map((status) => (
                <Skeleton key={status} className="h-[62px] rounded-card sm:h-[70px]" />
              ))}
            </div>
          )}
          {hasOffers && offers.data && (
            <StatusCards
              label={t('offers.status')}
              value={filters.status}
              onChange={(status) => set({ status })}
              items={OFFER_STATUS_FILTERS.map((status) => ({
                value: status,
                label: t(`offers.statusCards.${status}`),
                count: counts[status],
              }))}
            />
          )}
          {hasOffers && (
            <ListToolbar
              search={filters.search}
              onSearch={(search) => set({ search })}
              placeholder={t('offers.filters.search')}
            >
              <NativeSelect
                className="w-full sm:w-44"
                value={filters.kind}
                aria-label={t('offers.kind')}
                onChange={(event) => set({ kind: event.target.value as OfferFilters['kind'] })}
              >
                <NativeSelectOption value={ALL_KINDS}>
                  {t('offers.filters.allKinds')}
                </NativeSelectOption>
                {OFFER_KINDS.map((kind) => (
                  <NativeSelectOption key={kind} value={kind}>
                    {t(`offers.kinds.${kind}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                className="w-full sm:w-44"
                value={filters.group}
                aria-label={t('offers.group')}
                onChange={(event) => set({ group: event.target.value })}
              >
                <NativeSelectOption value={ALL_GROUPS}>
                  {t('offers.filters.allGroups')}
                </NativeSelectOption>
                {(groups.data ?? []).map((group) => (
                  <NativeSelectOption key={group.key} value={group.key}>
                    {group.name}
                  </NativeSelectOption>
                ))}
                <NativeSelectOption value={NO_GROUP}>
                  {t('offers.filters.noGroup')}
                </NativeSelectOption>
              </NativeSelect>
              <p
                className="ml-auto text-[13px] text-foreground-secondary tabular-nums"
                role="status"
              >
                {t('offers.count', shown.length)}
              </p>
            </ListToolbar>
          )}
          <DataTable
            columns={columns}
            rows={offers.data ? shown : undefined}
            rowKey={(offer) => offer.id}
            rowHref={(offer) => routePath('offer', { offer: offer.key })}
            loading={offers.isPending}
            empty={{ title: t('offers.noMatch') }}
          />
        </div>
      )}
      <OfferSheet
        key={String(creating)}
        open={creating && can}
        onClose={() => void navigate(routePath('offers'))}
        offers={offers.data ?? []}
        groups={groups.data ?? []}
      />
    </Page>
  );
}

// Stripe's Pricing column: the one active price and its cadence under it, « 2 prices », or none.
function PricingCell({ offer }: { offer: CatalogOffer }) {
  const { t } = useI18n();
  const format = useCatalogFormat();
  const pricing = offerPricing(offer);
  if (pricing.kind === 'none') {
    return <span className="text-foreground-secondary">{t('offers.noPrice')}</span>;
  }
  if (pricing.kind === 'many') {
    return <span className="tabular-nums">{t('offers.priceCount', pricing.count)}</span>;
  }
  return (
    <span className="flex flex-col">
      <span className="tabular-nums">{format.amount(pricing.price)}</span>
      <span className="text-[13px] text-foreground-secondary">{format.cadence(pricing.price)}</span>
    </span>
  );
}
