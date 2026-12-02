import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { ListToolbar } from '@/components/patterns/ListToolbar';
import { useI18n } from '@/i18n/i18n';
import { useCatalogOffers } from '@/pages/customers/customers.queries';

// Above a sales list, under its status tiles: the organization search, then the offer (when the
// list has one); they stack on a narrow screen.
export function SalesToolbar({
  messages,
  offer,
  onOffer,
  search,
  onSearch,
}: {
  // The list's own words: sales.subscriptions, sales.purchases or sales.checkouts.
  messages: string;
  // Without onOffer, no offer filter (checkouts have none).
  offer?: string;
  onOffer?: (offer: string) => void;
  search: string;
  onSearch: (search: string) => void;
}) {
  const { t } = useI18n();
  return (
    <ListToolbar search={search} onSearch={onSearch} placeholder={t(`${messages}.search`)}>
      {onOffer && <OfferSelect messages={messages} offer={offer ?? ''} onOffer={onOffer} />}
    </ListToolbar>
  );
}

// The offer filter, a catalog offer or all; it reads the catalog only when shown.
function OfferSelect({
  messages,
  offer,
  onOffer,
}: {
  messages: string;
  offer: string;
  onOffer: (offer: string) => void;
}) {
  const { t } = useI18n();
  const offers = useCatalogOffers();
  const sorted = (offers.data ?? []).toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <NativeSelect
      aria-label={t(`${messages}.offer`)}
      value={offer}
      onChange={(event) => onOffer(event.target.value)}
      className="w-full sm:w-44"
    >
      <NativeSelectOption value="">{t(`${messages}.allOffers`)}</NativeSelectOption>
      {sorted.map((one) => (
        <NativeSelectOption key={one.key} value={one.key}>
          {one.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
