import { Button } from '@shadcnstack/react/components/button';
import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { SearchField } from '@shadcnstack/react/components/search-field';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { cn } from '@shadcnstack/react/lib/utils';
import { Building2, Download, SearchX } from 'lucide-react';
import { Suspense, useMemo, useState } from 'react';
import { NavLink, Outlet, useMatch } from 'react-router';
import { routePath } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { EmptyState } from '@/components/patterns/EmptyState';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { PageFallback } from '@/components/patterns/PageFallback';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { SKELETON_ROWS } from '@/components/patterns/patterns.constants';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { useAnalytics } from '@/pages/overview/overview.queries';
import { COMMERCE_FILTERS, ORGANIZATION_SORTS } from './customers.constants';
import { moneyList, organizationSubtitle, organizationTitle } from './customers.helpers';
import { useDebouncedValue, useOrganizations, useOrganizationsExport } from './customers.queries';
import type {
  CommerceFilter,
  CustomerOrganization,
  OrganizationListQuery,
  OrganizationSort,
} from './customers.types';

// The organizations, master-detail: the list on the left (search, commercial status, order, CSV
// export, MRR per row),
// the open organization on the right. The list stays mounted while organizations open, so its
// search, filter and loaded pages hold. On a phone, one side at a time.
export function OrganizationsPage() {
  const atList = useMatch(ROUTES.customerOrganizations) !== null;
  return (
    <div className="grid min-h-full lg:grid-cols-[22rem_minmax(0,1fr)]">
      <aside
        className={cn(
          'flex-col border-border lg:sticky lg:top-0 lg:flex lg:max-h-dvh lg:overflow-y-auto lg:border-r',
          atList ? 'flex' : 'hidden',
        )}
      >
        <OrganizationList />
      </aside>
      <div className={cn('min-w-0', atList && 'hidden lg:block')}>
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}

// The detail side before an organization is chosen.
export function NoOrganizationSelected() {
  const { t } = useI18n();
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="w-full max-w-md">
        <EmptyState
          icon={Building2}
          title={t('customers.organizations.selectTitle')}
          description={t('customers.organizations.selectLead')}
        />
      </div>
    </div>
  );
}

function OrganizationList() {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CommerceFilter>('ALL');
  const [sort, setSort] = useState<OrganizationSort>('created');
  const [chosenCurrency, setChosenCurrency] = useState('');
  const q = useDebouncedValue(search.trim());
  // The money orders rank one currency at a time: the instance's, as its analytics give them.
  const currencies = useAnalytics({ period: '30d' }).data?.currencies;
  const currency = chosenCurrency || currencies?.[0] || '';
  const list: OrganizationListQuery = useMemo(
    () => ({ q, filter, sort, currency }),
    [q, filter, sort, currency],
  );
  const query = useOrganizations(list);
  const exporter = useOrganizationsExport();
  const rows = query.data?.pages.flatMap((page) => page.items);
  const byMoney = sort !== 'created';
  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <div className="flex flex-col gap-4 px-3 pt-6 pb-8 lg:pt-8">
      <div className="flex flex-col gap-1 px-2">
        <h1 className="text-xl leading-7 font-semibold tracking-[-0.01em]">
          {t('customerOrganizations.title')}
        </h1>
        <p className="text-sm text-foreground-secondary">{t('customers.organizations.lead')}</p>
      </div>
      <div className="flex flex-col gap-2 px-2">
        <SearchField
          className="h-control-md max-w-none flex-none text-sm"
          value={search}
          onValueChange={setSearch}
          placeholder={t('customerOrganizations.search')}
          clearLabel={t('patterns.clear')}
          aria-label={t('customerOrganizations.search')}
          aria-invalid={invalidSearch || undefined}
        />
        <FilterTabs
          label={t('customers.organizations.filterLabel')}
          options={COMMERCE_FILTERS.map((id) => ({
            id,
            label: t(`customers.organizations.filters.${id}`),
          }))}
          value={filter}
          onValueChange={setFilter}
        />
        <div className="flex items-center gap-2">
          <NativeSelect
            className="min-w-0 flex-1"
            aria-label={t('customers.organizations.sort.label')}
            value={sort}
            onChange={(event) => setSort(event.target.value as OrganizationSort)}
          >
            {ORGANIZATION_SORTS.map((one) => (
              <NativeSelectOption key={one} value={one} disabled={one !== 'created' && !currency}>
                {t(`customers.organizations.sort.${one}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {byMoney && currencies && currencies.length > 1 && (
            <NativeSelect
              className="w-24 flex-none"
              aria-label={t('customers.organizations.sort.currency')}
              value={currency}
              onChange={(event) => setChosenCurrency(event.target.value)}
            >
              {currencies.map((one) => (
                <NativeSelectOption key={one} value={one}>
                  {one}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button
            variant="outline"
            size="icon"
            aria-label={t('customers.organizations.export')}
            title={t('customers.organizations.export')}
            disabled={exporter.isPending}
            aria-busy={exporter.isPending || undefined}
            onClick={() => exporter.mutate(list)}
          >
            <Download aria-hidden="true" />
          </Button>
        </div>
        {exporter.isError && exporter.variables === list && <ErrorAlert error={exporter.error} />}
      </div>

      {query.isError && !rows ? (
        invalidSearch ? (
          <p className="px-2 text-sm text-destructive" role="alert">
            {t('customerOrganizations.searchInvalid')}
          </p>
        ) : (
          <div className="px-2">
            <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
          </div>
        )
      ) : query.isPending ? (
        <div className="flex flex-col gap-1">
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <Skeleton key={index} className="h-13 w-full" />
          ))}
        </div>
      ) : rows && rows.length > 0 ? (
        <>
          <nav aria-label={t('customers.organizations.listLabel')}>
            <ul className="flex flex-col gap-0.5">
              {rows.map((one) => (
                <li key={one.id}>
                  <OrganizationRow organization={one} />
                </li>
              ))}
            </ul>
          </nav>
          {query.isFetchNextPageError && <ErrorAlert error={query.error} />}
          <div className="flex items-center justify-between gap-3 px-2">
            <p className="text-xs text-foreground-secondary">
              {byMoney
                ? t(`customers.organizations.sort.${sort}Lead`, { currency })
                : t('customerOrganizations.newestFirst')}
            </p>
            <LoadMore
              hasMore={query.hasNextPage}
              loading={query.isFetchingNextPage}
              onLoad={() => void query.fetchNextPage()}
            />
          </div>
        </>
      ) : (
        <div className="px-2">
          <EmptyState
            icon={q || filter !== 'ALL' ? SearchX : Building2}
            title={
              q
                ? t('customerOrganizations.noMatch', { query: q })
                : filter !== 'ALL'
                  ? t('customers.organizations.noneWithStatus', {
                      status: t(`customers.organizations.filters.${filter}`),
                    })
                  : t('customers.organizations.emptyTitle')
            }
            description={!q && filter === 'ALL' ? t('customerOrganizations.none') : undefined}
          />
        </div>
      )}
    </div>
  );
}

// A row: tile, title and owner on the left; MRR and primary product (or Free / At risk) on the right.
function OrganizationRow({ organization }: { organization: CustomerOrganization }) {
  const { t, locale } = useI18n();
  const ref = {
    name: organization.name,
    ownerEmail: organization.owner?.email ?? null,
  };
  const { status, primaryProduct, mrr } = organization.commerce;
  const revenue = moneyList(locale, mrr);
  return (
    <NavLink
      to={routePath('customerOrganization', { organization: organization.id })}
      end={false}
      className={({ isActive }) =>
        cn(
          'focus-ring flex items-center gap-3 rounded-control px-2 py-2.5 transition-colors',
          isActive ? 'bg-brand-soft' : 'hover:bg-muted',
        )
      }
    >
      <EntityAvatar
        seed={organization.id}
        label={organizationTitle(t, ref)}
        imageUrl={organization.logoUrl}
        shape="square"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{organizationTitle(t, ref)}</span>
        <span className="truncate text-xs text-foreground-secondary">
          {organizationSubtitle(t, ref)}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="text-sm font-medium tabular-nums">
          {revenue ?? <span className="text-foreground-secondary">—</span>}
          {!revenue && <span className="sr-only">{t('customers.organizations.noMrr')}</span>}
        </span>
        <span
          className={cn(
            'max-w-32 truncate text-xs',
            status === 'AT_RISK' ? 'text-warning-foreground' : 'text-foreground-secondary',
          )}
        >
          {status === 'AT_RISK'
            ? primaryProduct
              ? t('customers.organizations.atRisk', {
                  product: primaryProduct.name,
                })
              : t('customers.organizations.status.AT_RISK')
            : (primaryProduct?.name ?? t('customers.organizations.status.FREE'))}
        </span>
      </span>
    </NavLink>
  );
}
