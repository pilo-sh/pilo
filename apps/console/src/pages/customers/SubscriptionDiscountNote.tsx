import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatMoney } from '@/lib/format';
import type { SubscriptionDiscount } from './customers.types';

// Under a subscription's price: its discount (« −20 % · LAUNCH20 · until 3 Mar 2027 »), linked to
// the discount. Muted and worded as over once it no longer applies.
export function SubscriptionDiscountNote({ discount }: { discount: SubscriptionDiscount | null }) {
  const { t, locale } = useI18n();
  if (!discount) return null;
  const value =
    discount.percentOff === null
      ? formatMoney(locale, discount.amountOff ?? 0, discount.currency ?? 'EUR')
      : new Intl.NumberFormat(locale, { style: 'percent' }).format(discount.percentOff / 100);
  const parts = [
    t('subscriptionDiscount.value', { value }),
    ...(discount.promotionCode ? [discount.promotionCode] : []),
    discount.active
      ? discount.endsAt
        ? t('subscriptionDiscount.until', { date: formatDate(locale, discount.endsAt) })
        : t('subscriptionDiscount.forever')
      : t('subscriptionDiscount.over'),
  ];
  return (
    <Link
      to={routePath('discount', { discount: discount.discountId })}
      className={
        discount.active
          ? 'text-xs whitespace-nowrap text-success-foreground hover:underline'
          : 'text-xs whitespace-nowrap text-foreground-secondary hover:underline'
      }
    >
      {parts.join(' · ')}
    </Link>
  );
}
