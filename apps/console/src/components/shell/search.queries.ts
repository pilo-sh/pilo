import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useProducts } from '@/pages/catalog/catalog.queries';
import { CUSTOMERS_API, CUSTOMERS_KEYS } from '@/pages/customers/customers.constants';
import { useDebouncedValue } from '@/pages/customers/customers.queries';
import type {
  CustomerAccount,
  CustomerOrganization,
  Page,
} from '@/pages/customers/customers.types';
import { get } from '@/lib/api';
import { SEARCH_MIN_LENGTH, SEARCH_RESULTS } from './shell.constants';
import { searchScore } from './search.rules';

// The records the palette finds for what is typed, once typing paused: accounts by the start of
// their email, organizations by id, owner email or part of a name (the API's own searches), and
// products by name or key among the catalog. A list the admin may not read stays empty.
export function useSearchRecords(typed: string, open: boolean) {
  const term = useDebouncedValue(typed.trim());
  const enabled = open && term.length >= SEARCH_MIN_LENGTH;

  const accounts = useQuery({
    queryKey: [...CUSTOMERS_KEYS.accounts, 'search', term],
    queryFn: () => get<Page<CustomerAccount>>(CUSTOMERS_API.accounts, { q: term }),
    enabled,
    retry: false,
    placeholderData: keepPreviousData,
  });
  const organizations = useQuery({
    queryKey: [...CUSTOMERS_KEYS.organizations, 'search', term],
    queryFn: () => get<Page<CustomerOrganization>>(CUSTOMERS_API.organizations, { q: term }),
    enabled,
    retry: false,
    placeholderData: keepPreviousData,
  });
  const products = useProducts();

  if (!enabled) return { accounts: [], organizations: [], products: [], loading: false };
  return {
    accounts: (accounts.data?.items ?? []).slice(0, SEARCH_RESULTS),
    organizations: (organizations.data?.items ?? []).slice(0, SEARCH_RESULTS),
    products: (products.data ?? [])
      .filter((product) => searchScore(`${product.name} ${product.key}`, term) > 0)
      .slice(0, SEARCH_RESULTS),
    loading: accounts.isFetching || organizations.isFetching,
  };
}
