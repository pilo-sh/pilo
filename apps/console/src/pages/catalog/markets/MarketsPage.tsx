import { Button } from '@shadcnstack/react/components/button';
import { Globe, Plus } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { PageTabs } from '@/components/patterns/PageTabs';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { ActiveBadge, Code, KeyText, NameCell } from '../CatalogParts';
import { MARKET_COUNTRIES_SHOWN } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { useMarkets } from '../catalog.queries';
import type { CatalogMarket, ListSheet, MarketsTab } from '../catalog.types';
import { MarketCoverage } from './MarketCoverage';
import { MarketSheet } from './MarketSheet';

// Countries that share a currency and their own prices, in two tabs: the markets (each with its
// countries, currency and status), and the coverage (what each product sells at in each market).
// Without markets, the default prices apply everywhere. A market is deactivated, never deleted.
// `sheet`: the new or edit sheet is open over the list (its own address), for owners and admins;
// an unknown market goes back to the list.
export function MarketsPage({ tab, sheet }: { tab: MarketsTab; sheet?: ListSheet }) {
  const { t } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const format = useCatalogFormat();
  const { market: editedKey } = useParams();
  const markets = useMarkets();
  const edited = markets.data?.find((one) => one.key === editedKey);
  const unknown = sheet === 'edit' && markets.data !== undefined && !edited;

  useEffect(() => {
    if (unknown) void navigate(routePath('markets'), { replace: true });
  }, [unknown, navigate]);

  const add = can ? (
    <Button asChild>
      <Link to={routePath('marketNew')}>
        <Plus aria-hidden="true" />
        {t('markets.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<CatalogMarket>[] = [
    {
      id: 'market',
      header: t('markets.market'),
      cell: (market) => (
        <NameCell icon={Globe} name={market.name} meta={<KeyText>{market.key}</KeyText>} />
      ),
    },
    {
      id: 'countries',
      header: t('markets.countries'),
      cell: (market) =>
        market.countries.length ? (
          <ul className="flex flex-wrap items-center gap-1">
            {market.countries.slice(0, MARKET_COUNTRIES_SHOWN).map((code) => (
              <li key={code}>
                <Code title={format.country(code)}>{code}</Code>
              </li>
            ))}
            {market.countries.length > MARKET_COUNTRIES_SHOWN && (
              <li
                className="text-[13px] text-foreground-secondary tabular-nums"
                title={market.countries.slice(MARKET_COUNTRIES_SHOWN).join(', ')}
              >
                +{market.countries.length - MARKET_COUNTRIES_SHOWN}
              </li>
            )}
          </ul>
        ) : (
          <span className="text-foreground-secondary">{t('markets.noCountry')}</span>
        ),
    },
    {
      id: 'currency',
      header: t('markets.currency'),
      cell: (market) => (
        <span className="font-mono text-[13px]" title={market.currency}>
          {market.currency}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('markets.status'),
      cell: (market) => (
        <ActiveBadge
          active={market.active}
          label={t(market.active ? 'markets.active' : 'markets.inactive')}
        />
      ),
    },
    ...(can
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('markets.actions')}</span>,
            className: 'text-right',
            cell: (market: CatalogMarket) => (
              <Button
                variant="ghost"
                size="sm"
                className="text-brand-text hover:text-brand-text"
                asChild
              >
                <Link
                  to={routePath('market', { market: market.key })}
                  aria-label={t('markets.editNamed', { name: market.name })}
                >
                  {t('markets.edit')}
                </Link>
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <Page
      title={t('markets.title')}
      description={t('markets.lead')}
      actions={markets.data?.length ? add : undefined}
    >
      <PageTabs
        label={t('markets.title')}
        tabs={[
          // Under a market's sheet, the markets tab stays the open one.
          { to: routePath('markets'), label: t('markets.tabs.markets'), end: !sheet },
          { to: routePath('marketCoverage'), label: t('markets.tabs.coverage') },
        ]}
      />
      {tab === 'coverage' ? (
        <MarketCoverage />
      ) : markets.isError ? (
        <ErrorAlert error={markets.error} onRetry={() => void markets.refetch()} />
      ) : markets.data?.length === 0 ? (
        <EmptyState
          icon={Globe}
          title={t('markets.empty.title')}
          description={t('markets.empty.lead')}
          action={add}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={markets.data}
            rowKey={(market) => market.key}
            loading={markets.isPending}
            empty={{
              title: t('markets.empty.title'),
              description: t('markets.empty.lead'),
              action: add,
            }}
          />
          {Boolean(markets.data?.length) && (
            <p className="text-[13px] text-foreground-secondary">{t('markets.foot')}</p>
          )}
        </>
      )}
      <MarketSheet
        key={sheet === 'edit' ? `edit-${edited?.key}` : String(sheet)}
        open={can && (sheet === 'new' || (sheet === 'edit' && edited !== undefined))}
        stored={sheet === 'edit' ? edited : undefined}
        markets={markets.data ?? []}
        onClose={() => void navigate(routePath('markets'))}
      />
    </Page>
  );
}
