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
  INITIAL_PRODUCT_FILTERS,
  NO_GROUP,
  PRODUCT_KIND_ICONS,
  PRODUCT_KINDS,
  PRODUCT_STATUS_FILTERS,
} from '../catalog.constants';
import { useGroups, useProducts } from '../catalog.queries';
import { filterProducts, productPricing, productStatusCounts } from '../catalog.rules';
import { useCatalogFormat } from '../catalog.format';
import type { CatalogProduct, ProductFilters } from '../catalog.types';
import { ProductSheet } from './ProductSheet';

// What customers can buy: each product with its kind, group, current revision, active prices,
// translations and status, filtered by name or key, kind, group and status. The API answers the
// whole catalog at once, so the filters apply here. `creating`: the New product sheet is open over
// the list (its own address), for owners and admins.
export function ProductsPage({ creating = false }: { creating?: boolean }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const products = useProducts();
  const groups = useGroups();
  const [filters, setFilters] = useState<ProductFilters>(INITIAL_PRODUCT_FILTERS);
  const shown = useMemo(
    () => filterProducts(products.data ?? [], filters),
    [products.data, filters],
  );
  const set = (patch: Partial<ProductFilters>) =>
    setFilters((current) => ({ ...current, ...patch }));
  const groupName = (key: string) => groups.data?.find((one) => one.key === key)?.name ?? key;
  const hasProducts = Boolean(products.data?.length);
  const counts = useMemo(() => productStatusCounts(products.data ?? []), [products.data]);

  const add = can ? (
    <Button asChild>
      <Link to={routePath('productNew')}>
        <Plus aria-hidden="true" />
        {t('products.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<CatalogProduct>[] = [
    {
      id: 'product',
      header: t('products.product'),
      cell: (product) => (
        <NameCell
          icon={PRODUCT_KIND_ICONS[product.kind]}
          name={
            <>
              <Link
                to={routePath('product', { product: product.key })}
                className="hover:underline"
                aria-label={t('products.openNamed', { name: product.name })}
              >
                {product.name}
              </Link>
              {product.visibility === 'PRIVATE' && (
                <StatusBadge tone="neutral">{t('products.visibilities.PRIVATE')}</StatusBadge>
              )}
              {!product.active && (
                <StatusBadge tone="neutral">{t('products.inactive')}</StatusBadge>
              )}
            </>
          }
          meta={
            <>
              <KeyText>{product.key}</KeyText>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{t(`products.kinds.${product.kind}`)}</span>
            </>
          }
        />
      ),
    },
    {
      id: 'pricing',
      header: t('products.pricing'),
      className: 'whitespace-nowrap',
      cell: (product) => <PricingCell product={product} />,
    },
    {
      id: 'group',
      header: t('products.group'),
      className: 'hidden md:table-cell',
      cell: (product) =>
        product.group ? (
          <span title={product.group}>{groupName(product.group)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'revision',
      header: t('products.revisionShort'),
      className: 'hidden lg:table-cell whitespace-nowrap tabular-nums',
      cell: (product) => t('products.revisionNumber', { number: product.currentRevision }),
    },
    {
      id: 'created',
      header: t('products.created'),
      className: 'hidden sm:table-cell whitespace-nowrap tabular-nums text-foreground-secondary',
      cell: (product) => formatDate(locale, product.createdAt),
    },
    {
      id: 'updated',
      header: t('products.updated'),
      className: 'hidden lg:table-cell whitespace-nowrap tabular-nums text-foreground-secondary',
      cell: (product) => formatDate(locale, product.updatedAt ?? product.createdAt),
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
    <Page title={t('products.title')} description={t('products.lead')} actions={hasProducts && add}>
      {products.isError ? (
        <ErrorAlert error={products.error} onRetry={() => void products.refetch()} />
      ) : products.data && !hasProducts ? (
        <EmptyState
          icon={Layers}
          title={t('products.empty.title')}
          description={t('products.empty.lead')}
          action={add}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {products.isPending && (
            <div className="grid grid-cols-3 gap-2 sm:gap-3" aria-hidden="true">
              {PRODUCT_STATUS_FILTERS.map((status) => (
                <Skeleton key={status} className="h-[62px] rounded-card sm:h-[70px]" />
              ))}
            </div>
          )}
          {hasProducts && products.data && (
            <StatusCards
              label={t('products.status')}
              value={filters.status}
              onChange={(status) => set({ status })}
              items={PRODUCT_STATUS_FILTERS.map((status) => ({
                value: status,
                label: t(`products.statusCards.${status}`),
                count: counts[status],
              }))}
            />
          )}
          {hasProducts && (
            <ListToolbar
              search={filters.search}
              onSearch={(search) => set({ search })}
              placeholder={t('products.filters.search')}
            >
              <NativeSelect
                className="w-full sm:w-44"
                value={filters.kind}
                aria-label={t('products.kind')}
                onChange={(event) => set({ kind: event.target.value as ProductFilters['kind'] })}
              >
                <NativeSelectOption value={ALL_KINDS}>
                  {t('products.filters.allKinds')}
                </NativeSelectOption>
                {PRODUCT_KINDS.map((kind) => (
                  <NativeSelectOption key={kind} value={kind}>
                    {t(`products.kinds.${kind}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                className="w-full sm:w-44"
                value={filters.group}
                aria-label={t('products.group')}
                onChange={(event) => set({ group: event.target.value })}
              >
                <NativeSelectOption value={ALL_GROUPS}>
                  {t('products.filters.allGroups')}
                </NativeSelectOption>
                {(groups.data ?? []).map((group) => (
                  <NativeSelectOption key={group.key} value={group.key}>
                    {group.name}
                  </NativeSelectOption>
                ))}
                <NativeSelectOption value={NO_GROUP}>
                  {t('products.filters.noGroup')}
                </NativeSelectOption>
              </NativeSelect>
              <p
                className="ml-auto text-[13px] text-foreground-secondary tabular-nums"
                role="status"
              >
                {t('products.count', shown.length)}
              </p>
            </ListToolbar>
          )}
          <DataTable
            columns={columns}
            rows={products.data ? shown : undefined}
            rowKey={(product) => product.id}
            rowHref={(product) => routePath('product', { product: product.key })}
            loading={products.isPending}
            empty={{ title: t('products.noMatch') }}
          />
        </div>
      )}
      <ProductSheet
        key={String(creating)}
        open={creating && can}
        onClose={() => void navigate(routePath('products'))}
        products={products.data ?? []}
        groups={groups.data ?? []}
      />
    </Page>
  );
}

// Stripe's Pricing column: the one active price and its cadence under it, « 2 prices », or none.
function PricingCell({ product }: { product: CatalogProduct }) {
  const { t } = useI18n();
  const format = useCatalogFormat();
  const pricing = productPricing(product);
  if (pricing.kind === 'none') {
    return <span className="text-foreground-secondary">{t('products.noPrice')}</span>;
  }
  if (pricing.kind === 'many') {
    return <span className="tabular-nums">{t('products.priceCount', pricing.count)}</span>;
  }
  return (
    <span className="flex flex-col">
      <span className="tabular-nums">{format.amount(pricing.price)}</span>
      <span className="text-[13px] text-foreground-secondary">{format.cadence(pricing.price)}</span>
    </span>
  );
}
