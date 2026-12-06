import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { useCatalogFormat } from '../catalog.format';
import { useProducts } from '../catalog.queries';
import { useDiscountLabels } from '../discounts/DiscountParts';
import { useDiscounts } from '../discounts/discounts.queries';
import { CHECKOUT_LINK_TONES } from './checkoutLinks.constants';
import { linkState } from './checkoutLinks.rules';
import type { CheckoutLink, CodeChoice, PriceChoice } from './checkoutLinks.types';

// The catalog's prices and the active promotion codes, named for the sheet and the list. A link
// keeps its price even once inactive, so every price is named; only active ones are offered.
export function useLinkChoices() {
  const products = useProducts();
  const discounts = useDiscounts();
  const format = useCatalogFormat();
  const labels = useDiscountLabels();
  const prices: PriceChoice[] = [];
  const offered: PriceChoice[] = [];
  for (const product of products.data ?? []) {
    for (const price of product.prices) {
      const label = price.market ? `${format.price(price)} · ${price.market}` : format.price(price);
      const choice = { id: price.id, product: product.name, label };
      prices.push(choice);
      if (product.active && price.active) offered.push(choice);
    }
  }
  const codes: CodeChoice[] = (discounts.data ?? [])
    .filter((discount) => discount.status === 'ACTIVE')
    .flatMap((discount) =>
      discount.codes
        .filter((code) => code.status === 'ACTIVE')
        .map((code) => ({
          id: code.id,
          code: code.code,
          discount: `${labels.value(discount)} · ${labels.duration(discount)}`,
        })),
    );
  return {
    prices,
    offered,
    codes,
    price: (id: string) => prices.find((one) => one.id === id),
    loading: products.isPending || discounts.isPending,
  };
}

// Active, expired (still active, but no checkout starts from it) or archived.
export function LinkStatusBadge({ link }: { link: CheckoutLink }) {
  const { t } = useI18n();
  const state = linkState(link);
  return (
    <StatusBadge tone={CHECKOUT_LINK_TONES[state]}>
      {t(`checkoutLinks.status.${state}`)}
    </StatusBadge>
  );
}
