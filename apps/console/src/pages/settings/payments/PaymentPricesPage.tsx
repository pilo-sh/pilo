import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { PaymentsLayout } from './PaymentsLayout';
import { usePriceLinkEditor } from './payments.editor';
import { billingProviderName, priceLabel, priceRows } from './payments.helpers';
import {
  useBillingProvider,
  useCatalogMarkets,
  useCatalogProducts,
  usePriceMappings,
  useUnlinkPrice,
} from './payments.queries';
import type { PriceRow } from './payments.types';
import { ProviderErrorAlert } from './ProviderErrorAlert';

// The payments prices tab: each catalog price and the provider's price it is paid with. A price
// without a link cannot be paid, though admins can still assign it. Listed: the active prices of
// active products, and any price still linked. Linking needs a connected provider, and happens in
// the price's own row.
export function PaymentPricesPage() {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const provider = useBillingProvider();
  const products = useCatalogProducts();
  const markets = useCatalogMarkets();
  const mappings = usePriceMappings();
  const editor = usePriceLinkEditor();
  const [unlinking, setUnlinking] = useState<PriceRow>();
  const unlink = useUnlinkPrice();

  const connected = Boolean(provider.data?.configured);
  const name = billingProviderName(provider.data?.provider);
  const editable = connected && canWrite;
  const failed = [provider, products, markets, mappings].find((query) => query.isError);
  const rows =
    products.data && markets.data && mappings.data
      ? priceRows(products.data, markets.data, mappings.data)
      : undefined;

  // Enter links, Escape gives up: the row is the form.
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      editor.submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      editor.cancel();
    }
  };

  const columns: DataColumn<PriceRow>[] = [
    {
      id: 'product',
      header: t('payments.prices.product'),
      cell: (row) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{row.productName}</span>
          <span className="font-mono text-xs text-foreground-secondary">{row.productKey}</span>
        </div>
      ),
    },
    {
      id: 'price',
      header: t('payments.prices.price'),
      cell: (row) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{priceLabel(t, locale, row.price)}</span>
          <span className="text-xs text-foreground-secondary">
            {row.marketName ?? t('payments.prices.defaultMarket')}
          </span>
        </div>
      ),
    },
    {
      id: 'external',
      header: t('payments.prices.providerPrice', { provider: connected ? name : '' }),
      cell: (row) =>
        editor.editing(row) ? (
          <div className="flex min-w-56 flex-col gap-1.5">
            <Input
              aria-label={t('payments.prices.externalId', { provider: name })}
              className="h-8 font-mono"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              value={editor.value}
              onChange={(event) => editor.setValue(event.target.value)}
              onKeyDown={keys}
              aria-invalid={editor.problem ? true : undefined}
              aria-describedby={editor.problem ? 'price-link-problem' : undefined}
            />
            {editor.problem && (
              <p id="price-link-problem" className="text-xs text-destructive">
                {editor.problem}
              </p>
            )}
          </div>
        ) : row.mapping ? (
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
                {editor.editing(row) ? (
                  <>
                    <Button variant="ghost" size="sm" onClick={editor.cancel}>
                      {t('payments.prices.cancel')}
                    </Button>
                    <Button size="sm" disabled={editor.pending} onClick={editor.submit}>
                      {editor.pending ? t('patterns.saving') : t('payments.prices.link')}
                    </Button>
                  </>
                ) : row.mapping ? (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => editor.start(row)}>
                      {t('payments.prices.change')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        unlink.reset();
                        setUnlinking(row);
                      }}
                    >
                      {t('payments.prices.unlink')}
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => editor.start(row)}>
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
              <p className="text-sm text-foreground-secondary">
                {t('payments.prices.lead', { provider: name })}
              </p>
            ) : (
              <Alert variant="warning">
                <AlertTitle>{t('payments.prices.notConnected')}</AlertTitle>
              </Alert>
            ))}
          {editor.failure ? <ProviderErrorAlert error={editor.failure} provider={name} /> : null}
          <DataTable
            columns={columns}
            rows={rows}
            loading={!rows || provider.isPending}
            rowKey={(row) => row.price.id}
            empty={{
              title: t('payments.prices.empty'),
              action: (
                <Button asChild variant="outline" size="sm">
                  <Link to={routePath('products')}>{t('payments.prices.openCatalog')}</Link>
                </Button>
              ),
            }}
          />
          {connected && (
            <p className="-mt-3 text-[13px] text-foreground-secondary">
              {t('payments.prices.note', { provider: name })}
            </p>
          )}
        </>
      )}
      {unlinking && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setUnlinking(undefined)}
          title={t('payments.prices.unlinkTitle')}
          description={t('payments.prices.unlinkLead', {
            product: unlinking.productName,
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
