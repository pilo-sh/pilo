import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { DISCOUNT_STATUS_TONES } from './discounts.constants';
import { isExpired } from './discounts.rules';
import type { Discount, DiscountStatus } from './discounts.types';

// How the discount screens word a discount: its value (« 20 % », « 5,00 € »), its duration
// (« Once », « 3 months », « Forever ») and what it applies to.
export function useDiscountLabels() {
  const { t, locale } = useI18n();
  return {
    value: (discount: Discount) =>
      discount.percentOff === null
        ? formatMoney(locale, discount.amountOff ?? 0, discount.currency ?? 'EUR')
        : new Intl.NumberFormat(locale, { style: 'percent' }).format(discount.percentOff / 100),
    duration: (discount: Discount) =>
      discount.duration === 'REPEATING'
        ? t('discounts.durations.months', discount.durationMonths ?? 0, {
            count: formatNumber(locale, discount.durationMonths ?? 0),
          })
        : t(`discounts.durations.${discount.duration}`),
    products: (discount: Discount) =>
      discount.productIds.length === 0
        ? t('discounts.allProducts')
        : t('discounts.productCount', discount.productIds.length, {
            count: formatNumber(locale, discount.productIds.length),
          }),
    limit: (max: number | null) =>
      max === null ? t('discounts.noLimit') : formatNumber(locale, max),
    expiry: (at: string | null) => (at ? formatDate(locale, at) : t('discounts.noExpiry')),
  };
}

// Active, expired (still active, but past its expiry: no checkout takes it) or archived.
export function DiscountStatusBadge({
  status,
  expiresAt,
}: {
  status: DiscountStatus;
  expiresAt: string | null;
}) {
  const { t } = useI18n();
  if (status === 'ACTIVE' && isExpired(expiresAt)) {
    return <StatusBadge tone="warning">{t('discounts.status.EXPIRED')}</StatusBadge>;
  }
  return (
    <StatusBadge tone={DISCOUNT_STATUS_TONES[status]}>
      {t(`discounts.status.${status}`)}
    </StatusBadge>
  );
}
