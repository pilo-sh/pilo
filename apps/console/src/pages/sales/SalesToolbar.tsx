import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { ListToolbar } from '@/components/patterns/ListToolbar';
import { useI18n } from '@/i18n/i18n';
import { useCatalogOffers } from '@/pages/customers/customers.queries';

// Above a sales list: the organization search, the offer, then the status chips with their counts.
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
  // The list's own words: sales.subscriptions or sales.purchases.
  messages: string;
  statuses: readonly { id: Status; label: string; count?: number }[];
  status: Status;
  onStatus: (status: Status) => void;
  offer: string;
  onOffer: (offer: string) => void;
  search: string;
  onSearch: (search: string) => void;
}) {
  const { t } = useI18n();
  const offers = useCatalogOffers();
  const sorted = (offers.data ?? []).toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-3">
      <ListToolbar search={search} onSearch={onSearch} placeholder={t(`${messages}.search`)}>
        <NativeSelect
          aria-label={t(`${messages}.offer`)}
          value={offer}
          onChange={(event) => onOffer(event.target.value)}
          className="w-full sm:w-48"
        >
          <NativeSelectOption value="">{t(`${messages}.allOffers`)}</NativeSelectOption>
          {sorted.map((one) => (
            <NativeSelectOption key={one.key} value={one.key}>
              {one.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </ListToolbar>
      <FilterTabs
        label={t(`${messages}.statusFilter`)}
        options={[...statuses]}
        value={status}
        onValueChange={onStatus}
      />
    </div>
  );
}
