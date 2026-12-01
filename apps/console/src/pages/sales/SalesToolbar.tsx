import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { ListToolbar } from '@/components/patterns/ListToolbar';
import { useI18n } from '@/i18n/i18n';
import { useCatalogOffers } from '@/pages/customers/customers.queries';

// Above a sales list, on one row: the status chips with their counts on the left, the offer (when
// the list has one) and the organization search on the right; they stack on a narrow screen.
export function SalesToolbar<Status extends string>({
  messages,
  statuses,
  status,
  onStatus,
  offer,
  onOffer,
  search,
  onSearch,
}: {
  // The list's own words: sales.subscriptions, sales.purchases or sales.checkouts.
  messages: string;
  statuses: readonly { id: Status; label: string; count?: number }[];
  status: Status;
  onStatus: (status: Status) => void;
  // Without onOffer, no offer filter (checkouts have none).
  offer?: string;
  onOffer?: (offer: string) => void;
  search: string;
  onSearch: (search: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <FilterTabs
        label={t(`${messages}.statusFilter`)}
        options={[...statuses]}
        value={status}
        onValueChange={onStatus}
      />
      <ListToolbar search={search} onSearch={onSearch} placeholder={t(`${messages}.search`)}>
        {onOffer && <OfferSelect messages={messages} offer={offer ?? ''} onOffer={onOffer} />}
      </ListToolbar>
    </div>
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
