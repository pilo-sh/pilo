import type { Translate } from '@/i18n/i18n.types';
import { formatMoney } from '@/lib/format';
import type { ConsoleLocale } from '@/i18n/i18n.types';
import {
  BILLING_PROVIDER_NAMES,
  EXTERNAL_PRICE_ID_MAX_LENGTH,
  INVOICE_ISSUER_FIELDS,
  INVOICE_ISSUER_MAX_LENGTHS,
  INVOICE_ISSUER_REQUIRED,
  MAX_GRACE_PERIOD_DAYS,
  PAYMENT_BASE_URL_MAX_LENGTH,
  PAYMENT_PERMISSION_ACCESS,
  PAYMENT_SECRET_MAX_LENGTH,
  BILLING_URL_MAX_LENGTH,
  WEBHOOK_PATH_PREFIX,
} from './payments.constants';
import type {
  CatalogMarketSummary,
  CatalogProductSummary,
  CatalogPrice,
  ProviderCatalogPrice,
  ConnectForm,
  InvoiceIssuer,
  InvoiceIssuerField,
  InvoiceIssuerForm,
  PaymentUsage,
  PriceMapping,
  PriceRow,
} from './payments.types';

// A payment provider's name, or its id when the console does not know it.
export function billingProviderName(provider: string | null | undefined): string {
  return provider ? (BILLING_PROVIDER_NAMES[provider] ?? provider) : '';
}

// The base a webhook address was registered under (the API's public address, #459): what comes
// before its path. Never this console's origin, which may be another host than the API's.
export function webhookBase(url: string | null | undefined): string {
  if (!url) return '';
  const at = url.indexOf(WEBHOOK_PATH_PREFIX);
  return at > 0 ? url.slice(0, at) : '';
}

// « 12 subscriptions · 1 checkout »: what still uses a connection, the parts at zero left out.
export function usageLabel(t: Translate, usage: PaymentUsage): string {
  return [
    usage.subscriptions > 0 ? t('payments.previous.subscriptions', usage.subscriptions) : undefined,
    usage.checkouts > 0 ? t('payments.previous.checkouts', usage.checkouts) : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function inUse(usage: PaymentUsage): boolean {
  return usage.subscriptions > 0 || usage.checkouts > 0;
}

// « Webhook endpoints (write) »: the access level depends on the permission's name only.
export function permissionLabel(t: Translate, te: (key: string) => boolean, permission: string) {
  const label = te(`payments.permissions.${permission}`)
    ? t(`payments.permissions.${permission}`)
    : permission;
  const access = PAYMENT_PERMISSION_ACCESS[permission];
  return access ? t(`payments.access.${access}`, { permission: label }) : label;
}

// The API's rule (configure-billing-provider.ts): an absolute http(s) address, without query,
// fragment or credentials.
function isBaseUrl(value: string): boolean {
  if (value.length > PAYMENT_BASE_URL_MAX_LENGTH) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function secretOk(value: string): boolean {
  return value.trim() !== '' && value.length <= PAYMENT_SECRET_MAX_LENGTH;
}

// The connect fields the API would refuse, checked before sending.
export function connectProblems(form: ConnectForm): string[] {
  return [
    ...(secretOk(form.apiSecret) ? [] : ['apiSecret']),
    ...(form.manual
      ? secretOk(form.webhookSecret)
        ? []
        : ['webhookSecret']
      : isBaseUrl(form.publicBaseUrl.trim())
        ? []
        : ['publicBaseUrl']),
  ];
}

// A return address template the API takes (assertUrlTemplate): an absolute http(s) URL once its
// `{…}` placeholders are left out.
export function isBillingUrl(value: string): boolean {
  if (value.length > BILLING_URL_MAX_LENGTH) return false;
  try {
    const url = new URL(value.replaceAll('{', '').replaceAll('}', ''));
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isGracePeriod(value: string): boolean {
  const days = Number(value);
  return (
    value.trim() !== '' && Number.isInteger(days) && days >= 0 && days <= MAX_GRACE_PERIOD_DAYS
  );
}

export function isExternalPriceId(value: string): boolean {
  return value !== '' && value.length <= EXTERNAL_PRICE_ID_MAX_LENGTH;
}

// « €9.00 / month », « €90.00 every 2 years », « €49.00 once ».
export function priceLabel(t: Translate, locale: ConsoleLocale, price: CatalogPrice): string {
  const amount = formatMoney(locale, price.amount, price.currency);
  if (price.type === 'one_time' || !price.interval) {
    return t('payments.prices.once', { amount });
  }
  return price.intervalCount > 1
    ? t(`payments.prices.every.${price.interval}`, { amount, count: price.intervalCount })
    : t(`payments.prices.per.${price.interval}`, { amount });
}

// One time first, then monthly, then yearly.
function cadenceRank(price: CatalogPrice): number {
  return price.interval === 'year' ? 2 : price.interval ? 1 : 0;
}

// The prices listed: the active prices of active products, and any price still linked; by product,
// then market (default first), then the shorter cadence.
export function priceRows(
  products: readonly CatalogProductSummary[],
  markets: readonly CatalogMarketSummary[],
  mappings: readonly PriceMapping[],
): PriceRow[] {
  const marketName = (key: string | null) =>
    key ? (markets.find((market) => market.key === key)?.name ?? key) : undefined;
  return products
    .flatMap((product) =>
      product.prices.flatMap((price) => {
        const mapping = mappings.find((one) => one.catalogPriceId === price.id);
        return (product.active && price.active) || mapping
          ? [
              {
                price,
                productName: product.name,
                productKey: product.key,
                productId: product.id,
                marketName: marketName(price.market),
                mapping,
              },
            ]
          : [];
      }),
    )
    .toSorted(
      (a, b) =>
        a.productName.localeCompare(b.productName) ||
        (a.price.market ?? '').localeCompare(b.price.market ?? '') ||
        cadenceRank(a.price) - cadenceRank(b.price),
    );
}

// A provider's price as people read it: it may bill by the day or week, or have no whole amount.
export function providerPriceLabel(
  t: Translate,
  locale: ConsoleLocale,
  price: ProviderCatalogPrice,
): string {
  const amount =
    price.amount === null
      ? t('payments.import.noAmount', { currency: price.currency.toUpperCase() })
      : formatMoney(locale, price.amount, price.currency);
  if (price.type === 'one_time' || !price.interval) return t('payments.prices.once', { amount });
  return price.intervalCount > 1
    ? t(`payments.prices.every.${price.interval}`, { amount, count: price.intervalCount })
    : t(`payments.prices.per.${price.interval}`, { amount });
}

export function invoiceIssuerForm(issuer: InvoiceIssuer | null): InvoiceIssuerForm {
  return {
    legalName: issuer?.legalName ?? '',
    address: issuer?.address ?? '',
    taxId: issuer?.taxId ?? '',
    legalNotice: issuer?.legalNotice ?? '',
  };
}

// The issuer to send: none when every field is empty, else trimmed with empty optional fields
// as null (the API trims the same way).
export function invoiceIssuerOf(form: InvoiceIssuerForm): InvoiceIssuer | null {
  const value = (field: InvoiceIssuerField) => form[field].trim();
  if (INVOICE_ISSUER_FIELDS.every((field) => value(field) === '')) return null;
  return {
    legalName: value('legalName'),
    address: value('address'),
    taxId: value('taxId') || null,
    legalNotice: value('legalNotice') || null,
  };
}

// The issuer fields the API would refuse: a required one left empty while invoices are on or the
// issuer is started, or one past its length.
export function invoiceIssuerProblems(
  form: InvoiceIssuerForm,
  invoicesOn: boolean,
): InvoiceIssuerField[] {
  const issuer = invoiceIssuerOf(form);
  return INVOICE_ISSUER_FIELDS.filter((field) => {
    const value = form[field].trim();
    if (value.length > INVOICE_ISSUER_MAX_LENGTHS[field]) return true;
    return (invoicesOn || issuer !== null) && INVOICE_ISSUER_REQUIRED.includes(field) && !value;
  });
}
