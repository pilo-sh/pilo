import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { useCan } from '@/lib/roles';
import { ImportSheet } from './ImportSheet';
import { PublicationReportAlert } from './PublicationReportAlert';
import { PaymentsLayout } from './PaymentsLayout';
import { usePriceLinkEditor } from './payments.editor';
import { billingProviderName, permissionLabel, priceLabel, priceRows } from './payments.helpers';
import {
  useBillingProvider,
  useCatalogMarkets,
  useCatalogProducts,
  usePriceMappings,
  usePublishCatalog,
  usePublishPrice,
  useTaxSettings,
  useUnlinkPrice,
} from './payments.queries';
import type { PriceRow } from './payments.types';
import { ProviderErrorAlert } from './ProviderErrorAlert';

// The payments prices tab: each catalog price and the provider's price it is paid with. A price
// without a link cannot be paid, though admins can still assign it. Listed: the active prices of
// active products, and any price still linked. With a connected provider, a price is published
// (Pilo creates the provider's product and price, docs/BILLING.md § 5.12), one by one or the whole
// catalog at once, or linked by hand to a price that exists there. A linked price whose tax
// behaviour differs from the tax setting is marked: it cannot be sold until published again.
export function PaymentPricesPage({ sheet }: { sheet?: 'import' }) {
  const { t, te, locale } = useI18n();
  const canWrite = useCan('write');
  const navigate = useNavigate();
  const provider = useBillingProvider();
  const products = useCatalogProducts();
  const markets = useCatalogMarkets();
  const mappings = usePriceMappings();
  const editor = usePriceLinkEditor();
  const [unlinking, setUnlinking] = useState<PriceRow>();
  const unlink = useUnlinkPrice();
  const publish = usePublishPrice();
  const publishAll = usePublishCatalog();
  const [publishing, setPublishing] = useState<PriceRow>();

  const connected = Boolean(provider.data?.configured);
  const name = billingProviderName(provider.data?.provider);
  const editable = connected && canWrite;
  const tax = useTaxSettings(connected);
  const conflicting = new Set(tax.data?.conflictingPriceIds ?? []);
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
          <div className="flex flex-col items-start gap-1">
            <span className="font-mono text-xs break-all">{row.mapping.externalPriceId}</span>
            <span className="text-xs text-foreground-secondary">
              {t(`payments.prices.origins.${row.mapping.origin}`)}
            </span>
            {conflicting.has(row.price.id) && (
              <StatusBadge tone="warning">{t('payments.prices.taxDiffers')}</StatusBadge>
            )}
          </div>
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
                  <>
                    <Button variant="ghost" size="sm" onClick={() => editor.start(row)}>
                      {t('payments.prices.linkExisting')}
                    </Button>
                    {/* A row without a link is an active price of an active product. */}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={publish.isPending}
                      onClick={() => {
                        setPublishing(row);
                        publish.mutate(row.price.id);
                      }}
                    >
                      {publish.isPending && publishing === row
                        ? t('payments.prices.publishing')
                        : t('payments.prices.publish')}
                    </Button>
                  </>
                )}
              </div>
            ),
          } satisfies DataColumn<PriceRow>,
        ]
      : []),
  ];

  if (sheet === 'import' && provider.data && !editable) {
    return <Navigate to={routePath('paymentPrices')} replace />;
  }
  const unpublished = rows?.some((row) => !row.mapping);
  const refused = [publishAll.error, publish.error].find((one) => one instanceof ApiError);
  const lacking = refused instanceof ApiError ? refused.permissions : undefined;

  return (
    <PaymentsLayout
      actions={
        editable ? (
          <div className="flex gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to={routePath('paymentImport')}>
                {t('payments.import.open', { provider: name })}
              </Link>
            </Button>
            {unpublished && (
              <Button size="sm" disabled={publishAll.isPending} onClick={() => publishAll.mutate()}>
                {publishAll.isPending
                  ? t('payments.prices.publishing')
                  : t('payments.prices.publishAll', { provider: name })}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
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
          {publish.error && publishing ? (
            <ProviderErrorAlert error={publish.error} provider={name} />
          ) : null}
          {publishAll.error ? (
            <ProviderErrorAlert error={publishAll.error} provider={name} />
          ) : null}
          {publishAll.data && rows ? (
            <PublicationReportAlert report={publishAll.data} rows={rows} provider={name} />
          ) : null}
          {/* A key without the rights stops a whole run, one price's or the catalog's. */}
          {lacking?.length ? (
            <p className="text-sm text-foreground-secondary">
              {t('payments.prices.permissionsLead', {
                provider: name,
                permissions: lacking.map((one) => permissionLabel(t, te, one)).join(', '),
              })}
            </p>
          ) : null}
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
            <p className="-mt-3 text-sm text-foreground-secondary">
              {t('payments.prices.note', { provider: name })}
            </p>
          )}
        </>
      )}
      {sheet === 'import' && editable && (
        <ImportSheet provider={name} onClose={() => void navigate(routePath('paymentPrices'))} />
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
