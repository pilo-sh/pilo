import { useMemo } from 'react';
import { useI18n } from '@/i18n/i18n';
import { formatMoney, formatNumber } from '@/lib/format';
import type {
  CatalogAllocation,
  CatalogEntitlement,
  CatalogPrice,
  PriceInput,
} from './catalog.types';

// The catalog's values in the admin's words: prices, cadences, grants, languages, countries.
export function useCatalogFormat() {
  const { t, locale } = useI18n();
  return useMemo(() => {
    const amount = (price: Pick<CatalogPrice, 'amount' | 'currency'>) =>
      formatMoney(locale, price.amount, price.currency);
    // « Monthly », « Every 3 months », « One time ».
    const cadence = (price: Pick<PriceInput, 'type' | 'interval' | 'intervalCount'>) => {
      if (price.type === 'one_time' || !price.interval) return t('product.prices.once');
      return price.intervalCount > 1
        ? t(`product.prices.every.${price.interval}`, { count: price.intervalCount })
        : t(`product.prices.per.${price.interval}`);
    };
    // A price in a sentence: « €19.00 / month », « €190.00 every 2 years », « €49.00 once ».
    const price = (one: CatalogPrice) => {
      const value = amount(one);
      if (one.type === 'one_time' || !one.interval)
        return t('payments.prices.once', { amount: value });
      return one.intervalCount > 1
        ? t(`payments.prices.every.${one.interval}`, { amount: value, count: one.intervalCount })
        : t(`payments.prices.per.${one.interval}`, { amount: value });
    };
    // « €29.00 Monthly »: a price and its cadence, to name it.
    const priceName = (one: CatalogPrice) => `${amount(one)} ${cadence(one)}`;
    const entitlementValue = (grant: CatalogEntitlement) => {
      if (typeof grant.value === 'boolean') {
        return t(grant.value ? 'productNew.entitlements.yes' : 'productNew.entitlements.no');
      }
      if (grant.value === 'unlimited') return t('productNew.entitlements.modes.UNLIMITED');
      const number = formatNumber(locale, grant.value);
      return grant.mode === 'INCREMENT' ? `+${number}` : number;
    };
    const expires = (grant: CatalogAllocation) => {
      if (!grant.expiration) return '—';
      return grant.expiration === 'after'
        ? t('product.grants.afterDays', grant.expirationDays ?? 0)
        : t(`productNew.allocations.expirations.${grant.expiration}`);
    };
    // A language's name in the console's language, capitalized (« French »); the code if unknown.
    const language = (code: string) => {
      try {
        const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
        return `${name.charAt(0).toLocaleUpperCase(locale)}${name.slice(1)}`;
      } catch {
        return code;
      }
    };
    // « French (fr) », or the code alone when the browser does not know it.
    const languageWithCode = (code: string) => {
      const name = language(code);
      return name.toLowerCase() === code.toLowerCase() ? code : `${name} (${code})`;
    };
    const country = (code: string) => {
      try {
        return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
      } catch {
        return code;
      }
    };
    const number = (value: number) => formatNumber(locale, value);
    return {
      amount,
      cadence,
      price,
      priceName,
      entitlementValue,
      expires,
      language,
      languageWithCode,
      country,
      number,
    };
  }, [t, locale]);
}
