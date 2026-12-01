import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FactList, FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { useCan } from '@/lib/roles';
import { PaymentsLayout } from './PaymentsLayout';
import { PRICE_MATCH_FIELDS, PRICE_MISMATCH } from './payments.constants';
import { billingProviderName, isExternalPriceId, priceLabel, priceRows } from './payments.helpers';
import {
  useBillingProvider,
  useCatalogMarkets,
  useCatalogOffers,
  useLinkPrice,
  usePriceMappings,
  useUnlinkPrice,
} from './payments.queries';
import type { PriceRow } from './payments.types';
import { ProviderErrorAlert } from './ProviderErrorAlert';

// The payments prices tab: each catalog price and the provider's price it is paid with. A price
// without a link cannot be paid, though admins can still assign it. Listed: the active prices of
// active offers, and any price still linked. Linking needs a connected provider.
export function PaymentPricesPage() {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const provider = useBillingProvider();
  const offers = useCatalogOffers();
  const markets = useCatalogMarkets();
  const mappings = usePriceMappings();
  const [linking, setLinking] = useState<PriceRow>();
  const [unlinking, setUnlinking] = useState<PriceRow>();
  const unlink = useUnlinkPrice();

  const connected = Boolean(provider.data?.configured);
  const name = billingProviderName(provider.data?.provider);
  const editable = connected && canWrite;
  const failed = [provider, offers, markets, mappings].find((query) => query.isError);
  const rows =
    offers.data && markets.data && mappings.data
      ? priceRows(offers.data, markets.data, mappings.data)
      : undefined;

  const columns: DataColumn<PriceRow>[] = [
    {
      id: 'offer',
      header: t('payments.prices.offer'),
      cell: (row) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{row.offerName}</span>
          <span className="font-mono text-xs text-muted-foreground">{row.offerKey}</span>
        </div>
      ),
    },
    {
      id: 'price',
      header: t('payments.prices.price'),
      cell: (row) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{priceLabel(t, locale, row.price)}</span>
          <span className="text-xs text-muted-foreground">
            {row.marketName ?? t('payments.prices.defaultMarket')}
          </span>
        </div>
      ),
    },
    {
      id: 'external',
      header: t('payments.prices.providerPrice', { provider: connected ? name : '' }),
      cell: (row) =>
        row.mapping ? (
          <span className="font-mono text-xs break-all">{row.mapping.externalPriceId}</span>
        ) : (
          <StatusBadge tone="warning">{t('payments.prices.notPayable')}</StatusBadge>
        ),
    },
    ...(editable
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('payments.prices.actions')}</span>,
            className: 'text-right',
            cell: (row: PriceRow) => (
              <div className="flex justify-end gap-1">
                {row.mapping ? (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setLinking(row)}>
                      {t('payments.prices.change')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        unlink.reset();
                        setUnlinking(row);
                      }}
                    >
                      {t('payments.prices.unlink')}
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => setLinking(row)}>
                    {t('payments.prices.link')}
                  </Button>
                )}
              </div>
            ),
          } satisfies DataColumn<PriceRow>,
        ]
      : []),
  ];

  return (
    <PaymentsLayout>
      {failed ? (
        <ErrorAlert error={failed.error} onRetry={() => void failed.refetch()} />
      ) : (
        <>
          {provider.data &&
            (connected ? (
              <p className="text-sm text-muted-foreground">
                {t('payments.prices.lead', { provider: name })}
              </p>
            ) : (
              <Alert variant="warning">
                <AlertTitle>{t('payments.prices.notConnected')}</AlertTitle>
              </Alert>
            ))}
          <DataTable
            columns={columns}
            rows={rows}
            loading={!rows || provider.isPending}
            rowKey={(row) => row.price.id}
            empty={{
              title: t('payments.prices.empty'),
              action: (
                <Button asChild variant="outline" size="sm">
                  <Link to={routePath('offers')}>{t('payments.prices.openCatalog')}</Link>
                </Button>
              ),
            }}
          />
          {connected && (
            <p className="text-sm text-muted-foreground">
              {t('payments.prices.note', { provider: name })}
            </p>
          )}
        </>
      )}
      {linking && (
        <LinkPriceSheet row={linking} provider={name} onClose={() => setLinking(undefined)} />
      )}
      {unlinking && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setUnlinking(undefined)}
          title={t('payments.prices.unlinkTitle')}
          description={t('payments.prices.unlinkLead', {
            offer: unlinking.offerName,
            price: priceLabel(t, locale, unlinking.price),
            provider: name,
          })}
          confirmLabel={t('payments.prices.unlink')}
          destructive
          pending={unlink.isPending}
          onConfirm={() =>
            unlink.mutate(unlinking.price.id, { onSuccess: () => setUnlinking(undefined) })
          }
        >
          {unlink.error ? <ProviderErrorAlert error={unlink.error} provider={name} /> : null}
        </ConfirmDialog>
      )}
    </PaymentsLayout>
  );
}

// Linking a catalog price to the provider's price, by its id: the API refuses a provider price
// that says something else than the catalog price, and the sheet says on what.
function LinkPriceSheet({
  row,
  provider,
  onClose,
}: {
  row: PriceRow;
  provider: string;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const link = useLinkPrice();
  const [value, setValue] = useState(row.mapping?.externalPriceId ?? '');
  const [problem, setProblem] = useState<string>();

  const submit = () => {
    setProblem(undefined);
    const externalPriceId = value.trim();
    if (!isExternalPriceId(externalPriceId)) {
      setProblem(t('payments.prices.required'));
      return;
    }
    link.mutate(
      { priceId: row.price.id, externalPriceId },
      {
        onSuccess: onClose,
        onError: (error) => {
          if (error instanceof ApiError && error.code === PRICE_MISMATCH) {
            const fields = PRICE_MATCH_FIELDS.filter((field) => error.fields.includes(field)).map(
              (field) => t(`payments.prices.fields.${field}`),
            );
            setProblem(t('payments.prices.mismatch', { fields: fields.join(', ') }));
          }
        },
      },
    );
  };
  const failure =
    link.error && !(link.error instanceof ApiError && link.error.code === PRICE_MISMATCH)
      ? link.error
      : undefined;

  return (
    <FormSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(row.mapping ? 'payments.prices.changeTitle' : 'payments.prices.linkTitle', {
        provider,
      })}
      description={t('payments.prices.note', { provider })}
      submitLabel={t('payments.prices.link')}
      pending={link.isPending}
      onSubmit={submit}
    >
      {failure ? <ProviderErrorAlert error={failure} provider={provider} /> : null}
      <FactList
        items={[
          { label: t('payments.prices.offer'), value: row.offerName },
          { label: t('payments.prices.price'), value: priceLabel(t, locale, row.price) },
          {
            label: t('payments.prices.market'),
            value: row.marketName ?? t('payments.prices.defaultMarket'),
          },
        ]}
      />
      <FormRow
        id="price-external-id"
        label={t('payments.prices.externalId', { provider })}
        error={problem}
      >
        <Input
          id="price-external-id"
          className="font-mono"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={problem ? true : undefined}
        />
      </FormRow>
    </FormSheet>
  );
}
