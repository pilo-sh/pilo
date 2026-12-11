import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { FormSheet } from '@/components/patterns/FormSheet';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { IMPORT_MAX_PRICES } from './payments.constants';
import { permissionLabel, providerPriceLabel } from './payments.helpers';
import { useImportProviderCatalog, useProviderCatalog } from './payments.queries';
import type {
  ImportItem,
  ImportReport,
  ProviderCatalogImportInput,
  ProviderCatalogPrice,
  ProviderCatalogProduct,
} from './payments.types';
import { ProviderErrorAlert } from './ProviderErrorAlert';

// Importing what the provider already sells (docs/BILLING.md § 5.14): the provider's products a
// page at a time, a box per price the catalog can say exactly, and Pilo creates the catalog
// entries already linked. An imported product is not offered and gives nothing until the admin
// completes it in the catalog; nothing is written at the provider.
export function ImportSheet({ provider, onClose }: { provider: string; onClose: () => void }) {
  const { t } = useI18n();
  const catalog = useProviderCatalog(true);
  const run = useImportProviderCatalog();
  const [chosen, setChosen] = useState<string[]>([]);
  const products = catalog.data?.pages.flatMap((page) => page.items) ?? [];
  const full = chosen.length >= IMPORT_MAX_PRICES;

  const toggle = (price: string, on: boolean) =>
    setChosen((current) => (on ? [...current, price] : current.filter((one) => one !== price)));

  const submit = () => {
    const input: ProviderCatalogImportInput = {
      products: products
        .map((product) => ({
          externalProductId: product.externalProductId,
          prices: product.prices
            .filter((price) => chosen.includes(price.externalPriceId))
            .map((price) => ({ externalPriceId: price.externalPriceId })),
        }))
        .filter((product) => product.prices.length > 0),
    };
    run.mutate(input, { onSuccess: () => setChosen([]) });
  };

  const unconfigured =
    catalog.error instanceof ApiError && catalog.error.code === 'BILLING_NOT_CONFIGURED';

  return (
    <FormSheet
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={t('payments.import.title', { provider })}
      description={t('payments.import.lead', { provider })}
      submitLabel={
        chosen.length ? t('payments.import.submit', chosen.length) : t('payments.import.submitNone')
      }
      pending={run.isPending}
      submitDisabled={chosen.length === 0}
      onSubmit={submit}
    >
      <Alert variant="info">
        <AlertTitle className="line-clamp-none">{t('payments.import.noteTitle')}</AlertTitle>
        <AlertDescription>{t('payments.import.note', { provider })}</AlertDescription>
      </Alert>
      {run.error ? <RunRefusal error={run.error} provider={provider} /> : null}
      {run.data ? (
        <ImportReportAlert report={run.data} products={products} provider={provider} />
      ) : null}
      {unconfigured ? (
        <Alert variant="warning">
          <AlertTitle>{t('payments.prices.notConnected')}</AlertTitle>
        </Alert>
      ) : catalog.isError ? (
        <div className="flex flex-col items-start gap-2">
          <RunRefusal error={catalog.error} provider={provider} />
          <Button type="button" variant="outline" size="sm" onClick={() => void catalog.refetch()}>
            {t('patterns.retry')}
          </Button>
        </div>
      ) : catalog.isPending ? (
        <p className="text-sm text-foreground-secondary">{t('patterns.loading')}</p>
      ) : products.length === 0 ? (
        <p className="text-sm text-foreground-secondary">
          {t('payments.import.empty', { provider })}
        </p>
      ) : (
        <>
          {full && (
            <p className="text-sm text-foreground-secondary">
              {t('payments.import.limit', { max: IMPORT_MAX_PRICES })}
            </p>
          )}
          <ul className="flex flex-col gap-3">
            {products.map((product) => (
              <ProductItem
                key={product.externalProductId}
                product={product}
                chosen={chosen}
                full={full}
                disabled={run.isPending}
                onToggle={toggle}
              />
            ))}
          </ul>
          {catalog.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={catalog.isFetchingNextPage}
              onClick={() => void catalog.fetchNextPage()}
            >
              {catalog.isFetchingNextPage ? t('patterns.loading') : t('patterns.loadMore')}
            </Button>
          )}
        </>
      )}
    </FormSheet>
  );
}

function ProductItem({
  product,
  chosen,
  full,
  disabled,
  onToggle,
}: {
  product: ProviderCatalogProduct;
  chosen: readonly string[];
  full: boolean;
  disabled: boolean;
  onToggle: (price: string, on: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{product.name}</span>
        <span className="font-mono text-xs text-foreground-secondary">
          {product.externalProductId}
        </span>
        {!product.active && (
          <StatusBadge tone="neutral">{t('payments.import.archived')}</StatusBadge>
        )}
        {product.productId && (
          <StatusBadge tone="neutral">{t('payments.import.inCatalog')}</StatusBadge>
        )}
      </div>
      {product.prices.length === 0 ? (
        <p className="text-sm text-foreground-secondary">{t('payments.import.noPrice')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {product.prices.map((price) => (
            <PriceItem
              key={price.externalPriceId}
              price={price}
              checked={chosen.includes(price.externalPriceId)}
              disabled={
                disabled || !price.importable || (full && !chosen.includes(price.externalPriceId))
              }
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function PriceItem({
  price,
  checked,
  disabled,
  onToggle,
}: {
  price: ProviderCatalogPrice;
  checked: boolean;
  disabled: boolean;
  onToggle: (price: string, on: boolean) => void;
}) {
  const { t, te, locale } = useI18n();
  const id = `import-${price.externalPriceId}`;
  const reason = price.reason
    ? te(`payments.import.reasons.${price.reason}`)
      ? t(`payments.import.reasons.${price.reason}`)
      : price.reason
    : undefined;
  return (
    <li className="flex items-start gap-2">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(on) => onToggle(price.externalPriceId, on === true)}
      />
      <label htmlFor={id} className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <span>{providerPriceLabel(t, locale, price)}</span>
        <span className="font-mono text-xs break-all text-foreground-secondary">
          {price.externalPriceId}
        </span>
        {!price.importable && reason && (
          <span className="text-xs text-foreground-secondary">{reason}</span>
        )}
      </label>
    </li>
  );
}

// A refusal that stopped the whole read or import: what was imported stays, running it again
// completes it. A key without the rights names those it lacks.
function RunRefusal({ error, provider }: { error: unknown; provider: string }) {
  const { t, te } = useI18n();
  const lacking = error instanceof ApiError ? error.permissions : undefined;
  return (
    <div className="flex flex-col gap-2">
      <ProviderErrorAlert error={error} provider={provider} />
      {lacking?.length ? (
        <p className="text-sm text-foreground-secondary">
          {t('payments.prices.permissionsLead', {
            provider,
            permissions: lacking.map((one) => permissionLabel(t, te, one)).join(', '),
          })}
        </p>
      ) : null}
    </div>
  );
}

// What the import did: the counts, each failure with its reason, and the products it created,
// which wait in the catalog to be completed and activated.
function ImportReportAlert({
  report,
  products,
  provider,
}: {
  report: ImportReport;
  products: readonly ProviderCatalogProduct[];
  provider: string;
}) {
  const { t, te, locale } = useI18n();
  const { counts } = report;
  const failures = report.items.filter((item) => item.outcome === 'FAILED');
  const created = report.products.filter((product) => product.created).length;
  const summary = [
    t('payments.import.imported', counts.imported),
    counts.unchanged ? t('payments.import.unchanged', counts.unchanged) : '',
    counts.skipped ? t('payments.import.skipped', counts.skipped) : '',
    counts.failed ? t('payments.import.failed', counts.failed) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const label = (item: ImportItem) => {
    const product = products.find((one) => one.externalProductId === item.externalProductId);
    const price = product?.prices.find((one) => one.externalPriceId === item.externalPriceId);
    return product && price
      ? `${product.name} · ${providerPriceLabel(t, locale, price)}`
      : item.externalPriceId;
  };
  const reason = (item: ImportItem) => {
    const refused = item.error?.details?.reason;
    if (item.error?.code === 'CATALOG_ENTRY_REFUSED' && refused) {
      const key = `payments.import.refused.${refused}`;
      if (te(key)) return t(key);
    }
    const key = `payments.import.errors.${item.error?.code ?? ''}`;
    return te(key) ? t(key, { provider }) : t('payments.import.errors.other', { provider });
  };

  return (
    <Alert variant={failures.length ? 'warning' : 'success'} role="status">
      <AlertTitle className="line-clamp-none">{summary}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-2">
        {failures.length > 0 && (
          <ul className="flex list-disc flex-col gap-1 pl-4">
            {failures.map((item) => (
              <li key={item.externalPriceId}>
                {t('payments.publication.failure', { price: label(item), reason: reason(item) })}
              </li>
            ))}
          </ul>
        )}
        {created > 0 && (
          <>
            <span>{t('payments.import.created', created)}</span>
            <Button asChild variant="outline" size="sm">
              <Link to={routePath('products')}>{t('payments.prices.openCatalog')}</Link>
            </Button>
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}
