import { CURRENCY_PATTERN, INTERVAL_COUNT_MAX, PRICE_AMOUNT_MAX } from '~/console.constants';
import type {
  CatalogMarketSummary,
  CatalogOffer,
  CatalogPrice,
  PriceForm,
  PriceInput,
} from '~/console.types';

// How many minor units a currency has (two for EUR, none for JPY); two when the browser does
// not know it.
export function currencyDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

// The amount typed (« 24.00 », « 24,5 », « 24 ») in minor units; NaN when it is not one.
export function minorAmount(typed: string, currency: string): number {
  const digits = currencyDigits(currency);
  const match = /^(\d+)(?:[.,](\d*))?$/.exec(typed.trim());
  if (!match || (match[2]?.length ?? 0) > digits) {
    return Number.NaN;
  }
  const minor = Number(match[1]) * 10 ** digits + Number((match[2] ?? '').padEnd(digits, '0') || 0);
  return minor <= PRICE_AMOUNT_MAX ? minor : Number.NaN;
}

// The currency a price is in: its market's, or the one typed for a default price.
export function formCurrency(form: PriceForm, markets: readonly CatalogMarketSummary[]): string {
  const market = markets.find((one) => one.key === form.market);
  return (market?.currency ?? form.currency).trim().toUpperCase();
}

export function priceInput(form: PriceForm, markets: readonly CatalogMarketSummary[]): PriceInput {
  const currency = formCurrency(form, markets);
  const recurring = form.type === 'recurring';
  return {
    marketKey: form.market || null,
    type: form.type,
    amount: minorAmount(form.amount, currency),
    currency,
    interval: recurring ? form.interval : null,
    intervalCount: recurring ? Number(form.intervalCount.trim()) : 1,
  };
}

// What the API would refuse (libs/domains/catalog, price.ts), by field.
export function priceProblems(input: PriceInput): string[] {
  return [
    ...(Number.isNaN(input.amount) ? ['amount'] : []),
    ...(CURRENCY_PATTERN.test(input.currency) ? [] : ['currency']),
    ...(Number.isInteger(input.intervalCount) &&
    input.intervalCount >= 1 &&
    input.intervalCount <= INTERVAL_COUNT_MAX
      ? []
      : ['intervalCount']),
  ];
}

// The active price the new one would sit beside (same market and cadence): the API refuses it
// until that one is withdrawn.
export function cadenceTaken(offer: CatalogOffer, input: PriceInput): CatalogPrice | undefined {
  return activeTwin(offer, {
    id: '',
    market: input.marketKey,
    type: input.type,
    amount: input.amount,
    currency: input.currency,
    interval: input.interval,
    intervalCount: input.intervalCount,
    active: false,
  });
}
