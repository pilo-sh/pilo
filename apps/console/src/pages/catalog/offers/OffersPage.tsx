import { Button } from '@shadcnstack/react/components/button';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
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
import { useCan } from '@/lib/roles';
import { EmptyState } from '@/components/patterns/EmptyState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { ActiveBadge, Code } from '../CatalogParts';
import {
  ALL_GROUPS,
  ALL_KINDS,
  INITIAL_OFFER_FILTERS,
  NO_GROUP,
  OFFER_KINDS,
  OFFER_STATUS_FILTERS,
} from '../catalog.constants';
import { useGroups, useOffers } from '../catalog.queries';
import { activePriceCount, filterOffers, offerLocales } from '../catalog.rules';
import type { CatalogOffer, OfferFilters } from '../catalog.types';
import { OfferSheet } from './OfferSheet';

// What customers can buy: each offer with its kind, group, current revision, active prices,
// translations and status, filtered by name or key, kind, group and status. The API answers the
// whole catalog at once, so the filters apply here. `creating`: the New offer sheet is open over
// the list (its own address), for owners and admins.
export function OffersPage({ creating = false }: { creating?: boolean }) {
  const { t } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const offers = useOffers();
  const groups = useGroups();
  const [filters, setFilters] = useState<OfferFilters>(INITIAL_OFFER_FILTERS);
  const shown = useMemo(() => filterOffers(offers.data ?? [], filters), [offers.data, filters]);
  const set = (patch: Partial<OfferFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const groupName = (key: string) => groups.data?.find((one) => one.key === key)?.name ?? key;
  const hasOffers = Boolean(offers.data?.length);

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
        <div className="flex min-w-0 flex-col items-start gap-1">
          <Link
            to={routePath('offer', { offer: offer.key })}
            className="font-medium break-words hover:underline"
            aria-label={t('offers.openNamed', { name: offer.name })}
          >
            {offer.name}
          </Link>
          <Code>{offer.key}</Code>
        </div>
      ),
    },
    {
      id: 'kind',
      header: t('offers.kind'),
      cell: (offer) => <StatusBadge tone="neutral">{t(`offers.kinds.${offer.kind}`)}</StatusBadge>,
    },
    {
      id: 'group',
      header: t('offers.group'),
      cell: (offer) =>
        offer.group ? (
          <span title={offer.group}>{groupName(offer.group)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'revision',
      header: t('offers.revision'),
      cell: (offer) => (
        <span className="tabular-nums">
          {t('offers.revisionNumber', { number: offer.currentRevision })}
        </span>
      ),
    },
    {
      id: 'prices',
      header: t('offers.activePrices'),
      numeric: true,
      cell: (offer) => {
        const count = activePriceCount(offer);
        return <span className={count ? undefined : 'text-foreground-secondary'}>{count}</span>;
      },
    },
    {
      id: 'translations',
      header: t('offers.translations'),
      cell: (offer) =>
        offerLocales(offer).length ? (
          <span className="flex flex-wrap gap-1">
            {offerLocales(offer).map((code) => (
              <Code key={code}>{code}</Code>
            ))}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'status',
      header: t('offers.status'),
      cell: (offer) => (
        <ActiveBadge
          active={offer.active}
          label={t(offer.active ? 'offers.active' : 'offers.inactive')}
        />
      ),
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
        <>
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
              <NativeSelect
                className="w-full sm:w-44"
                value={filters.status}
                aria-label={t('offers.status')}
                onChange={(event) => set({ status: event.target.value as OfferFilters['status'] })}
              >
                {OFFER_STATUS_FILTERS.map((status) => (
                  <NativeSelectOption key={status} value={status}>
                    {t(`offers.filters.statuses.${status}`)}
                  </NativeSelectOption>
                ))}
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
        </>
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
