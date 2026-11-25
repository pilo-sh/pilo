import type { CatalogPrice } from '~/console.types';

// A price as read in a sentence: « €19.00 / month », « €190.00 every 2 years », « €49.00 once ».
export function usePriceLabel() {
  const { t, locale } = useI18n();
  return (price: CatalogPrice) => {
    const amount = formatAmount(price, locale.value);
    if (price.type === 'one_time') {
      return t('payments.prices.once', { amount });
    }
    return price.intervalCount > 1
      ? t(`payments.prices.every.${price.interval}`, { amount, count: price.intervalCount })
      : t(`payments.prices.per.${price.interval}`, { amount });
  };
}
