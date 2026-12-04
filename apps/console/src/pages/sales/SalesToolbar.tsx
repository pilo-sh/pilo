import { Button } from '@shadcnstack/react/components/button';
import { DateRangePicker } from '@shadcnstack/react/components/date-range-picker';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import type { DateRange } from '@shadcnstack/react/components/range-calendar';
import { X } from 'lucide-react';
import { ListToolbar } from '@/components/patterns/ListToolbar';
import { useI18n } from '@/i18n/i18n';
import { useCatalogProducts } from '@/pages/customers/customers.queries';
import { NO_RANGE } from './sales.constants';

// Above a sales list, under its status tiles: the organization search, the creation dates, then
// the product (when the list has one); they stack on a narrow screen.
export function SalesToolbar({
  messages,
  product,
  onProduct,
  search,
  onSearch,
  range,
  onRange,
}: {
  // The list's own words: sales.subscriptions, sales.purchases or sales.checkouts.
  messages: string;
  // Without onProduct, no product filter (checkouts have none).
  product?: string;
  onProduct?: (product: string) => void;
  search: string;
  onSearch: (search: string) => void;
  range: DateRange;
  onRange: (range: DateRange) => void;
}) {
  const { t, locale } = useI18n();
  return (
    <ListToolbar search={search} onSearch={onSearch} placeholder={t(`${messages}.search`)}>
      <div className="flex w-full items-center gap-1 sm:w-64">
        <DateRangePicker
          value={range}
          onValueChange={onRange}
          placeholder={t('sales.range.any')}
          locale={locale}
        />
        {range.start && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0"
            aria-label={t('sales.range.clear')}
            onClick={() => onRange(NO_RANGE)}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      {onProduct && (
        <ProductSelect messages={messages} product={product ?? ''} onProduct={onProduct} />
      )}
    </ListToolbar>
  );
}

// The product filter, a catalog product or all; it reads the catalog only when shown.
function ProductSelect({
  messages,
  product,
  onProduct,
}: {
  messages: string;
  product: string;
  onProduct: (product: string) => void;
}) {
  const { t } = useI18n();
  const products = useCatalogProducts();
  const sorted = (products.data ?? []).toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <NativeSelect
      aria-label={t(`${messages}.product`)}
      value={product}
      onChange={(event) => onProduct(event.target.value)}
      className="w-full sm:w-44"
    >
      <NativeSelectOption value="">{t(`${messages}.allProducts`)}</NativeSelectOption>
      {sorted.map((one) => (
        <NativeSelectOption key={one.key} value={one.key}>
          {one.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
