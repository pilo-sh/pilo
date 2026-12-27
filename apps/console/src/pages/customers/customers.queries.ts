import type { InfiniteData } from '@tanstack/react-query';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { del, download, get, patch, post, put } from '@/lib/api';
import type { QueryParams } from '@/lib/api.types';
import {
  CUSTOMERS_API,
  CUSTOMERS_KEYS,
  LEDGER_PAGE_SIZE,
  USAGE_EVENTS_PAGE_SIZE,
  LIST_MAX_PAGES,
  LIST_PAGE_SIZE,
  SEARCH_DELAY_MS,
  SUSPENDED_FILTER,
} from './customers.constants';
import { SALES_KEYS } from '@/pages/sales/sales.constants';
import { isNotFound } from './customers.helpers';
import type {
  OrganizationMember,
  OrganizationProject,
  ActivityFilter,
  OrganizationActivity,
  AccessFilter,
  AccountAccess,
  AccountMembership,
  CancelTiming,
  CatalogGroup,
  CatalogMarket,
  CatalogProduct,
  CommerceSaleInput,
  CreditGrantInput,
  CustomerAccount,
  CustomerOrganization,
  OrganizationListQuery,
  OrganizationUsageEvent,
  UsageSpan,
  UsageTotal,
  CustomerPurchase,
  CustomerSubscription,
  LedgerEntry,
  OrganizationCommerce,
  OrganizationCredits,
  OrganizationDetail,
  Page,
  SubscriptionChangeInput,
} from './customers.types';

function accountPath(id: string): string {
  return `${CUSTOMERS_API.accounts}/${encodeURIComponent(id)}`;
}

function organizationPath(id: string): string {
  return `${CUSTOMERS_API.organizations}/${encodeURIComponent(id)}`;
}

// A typed value once typing paused: what a list searches for.
export function useDebouncedValue<T>(value: T, delay = SEARCH_DELAY_MS): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

// The application's users, newest first, a page at a time: q is the start of an email, the
// filter keeps one access level, or the suspended accounts.
export function useAccounts(q: string, filter: AccessFilter) {
  return useInfiniteQuery({
    queryKey: [...CUSTOMERS_KEYS.accounts, q, filter],
    queryFn: ({ pageParam }) =>
      get<Page<CustomerAccount>>(CUSTOMERS_API.accounts, {
        q: q || undefined,
        access: filter === 'ALL' || filter === SUSPENDED_FILTER ? undefined : filter,
        status: filter === SUSPENDED_FILTER ? SUSPENDED_FILTER : undefined,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

// After a change to an account: the lists show the answer at once, then read again (a filtered
// list loses the account).
function useAccountUpdate() {
  const client = useQueryClient();
  return async (account: CustomerAccount) => {
    client.setQueriesData<InfiniteData<Page<CustomerAccount>>>(
      { queryKey: CUSTOMERS_KEYS.accounts },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((one) => (one.id === account.id ? { ...one, ...account } : one)),
          })),
        },
    );
    await client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.accounts });
  };
}

// Gives an account access, or puts it back on the waitlist.
export function useChangeAccess() {
  const update = useAccountUpdate();
  return useMutation({
    mutationFn: ({ id, access }: { id: string; access: AccountAccess }) =>
      patch<CustomerAccount>(accountPath(id), { access }),
    onSuccess: update,
  });
}

// Suspends an account (its sessions end, every sign-in is refused), or reinstates it. Its
// organizations and subscriptions do not change.
export function useSuspendAccount() {
  const update = useAccountUpdate();
  return useMutation({
    mutationFn: ({ id, suspended }: { id: string; suspended: boolean }) =>
      post<CustomerAccount>(`${accountPath(id)}/${suspended ? 'suspend' : 'reinstate'}`),
    onSuccess: update,
  });
}

// Ends every session of an account: it stays able to sign in again.
export function useEndAccountSessions() {
  return useMutation({
    mutationFn: (id: string) => del<void>(`${accountPath(id)}/sessions`),
  });
}

// Deletes an account for good: its sessions, sign-in methods and personal organization go with it,
// it leaves its other organizations. Refused (409) while it owns a team organization or one of its
// organizations has a running paid subscription. The lists lose it at once, then read again.
// Removes an account's photo, whatever its source (ADR-027): moderation. An admin never uploads
// one. The account then shows its initials.
export function useRemoveAccountAvatar() {
  const update = useAccountUpdate();
  return useMutation({
    mutationFn: (account: CustomerAccount) => del<void>(`${accountPath(account.id)}/avatar`),
    onSuccess: (_, account) => update({ ...account, avatarUrl: null }),
  });
}

export function useDeleteAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del<void>(accountPath(id)),
    onSuccess: async (_, id) => {
      client.setQueriesData<InfiniteData<Page<CustomerAccount>>>(
        { queryKey: CUSTOMERS_KEYS.accounts },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.filter((one) => one.id !== id),
            })),
          },
      );
      await client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.accounts });
    },
  });
}

// The organizations an account belongs to, with its role in each, oldest membership first.
export function useAccountOrganizations(id: string | undefined) {
  return useQuery({
    queryKey: CUSTOMERS_KEYS.accountOrganizations(id ?? ''),
    queryFn: async () =>
      (await get<{ items: AccountMembership[] }>(`${accountPath(id ?? '')}/organizations`)).items,
    enabled: id !== undefined,
  });
}

// Every organization, newest first, a page at a time; or, sorted by MRR or revenue, the highest
// amounts in one currency, one page (#532). The query is an organization id, an owner's email
// (both exact) or part of a name; the filter keeps one commercial status.
export function useOrganizations(list: OrganizationListQuery) {
  const byMoney = list.sort !== 'created';
  return useInfiniteQuery({
    queryKey: [...CUSTOMERS_KEYS.organizations, list.q, list.filter, list.sort, list.currency],
    queryFn: ({ pageParam }) =>
      get<Page<CustomerOrganization>>(CUSTOMERS_API.organizations, {
        ...organizationListParams(list),
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    enabled: !byMoney || list.currency !== '',
  });
}

// The organizations list as a CSV file, with its search, filter and order (#532).
export function useOrganizationsExport() {
  return useMutation({
    mutationFn: (list: OrganizationListQuery) =>
      download(`${CUSTOMERS_API.organizations}/export`, organizationListParams(list)),
  });
}

function organizationListParams(list: OrganizationListQuery) {
  const byMoney = list.sort !== 'created';
  return {
    q: list.q || undefined,
    commerce: list.filter === 'ALL' ? undefined : list.filter,
    sort: byMoney ? list.sort : undefined,
    currency: byMoney ? list.currency : undefined,
  };
}

// One organization by its id: what titles its pages and gives its figures. Null when no
// organization has this id.
export function useOrganization(id: string) {
  return useQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'summary'],
    queryFn: async () => {
      try {
        return await get<OrganizationDetail>(organizationPath(id));
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },
  });
}

export function useCommerce(id: string) {
  return useQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'commerce'],
    queryFn: () => get<OrganizationCommerce>(`${organizationPath(id)}/commerce`),
  });
}

export function useCredits(id: string) {
  return useQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'credits'],
    queryFn: () => get<OrganizationCredits>(`${organizationPath(id)}/credits`),
  });
}

// An organization's current members and its projects, oldest first, read whole (up to
// LIST_MAX_PAGES pages) to name the accounts and projects its activity mentions.
export function useMembers(id: string) {
  return useQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'members'],
    queryFn: () => allPages<OrganizationMember>(`${organizationPath(id)}/members`),
  });
}

export function useProjects(id: string) {
  return useQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'projects'],
    queryFn: () => allPages<OrganizationProject>(`${organizationPath(id)}/projects`),
  });
}

// One page, then the next ones through its cursor while pages remain.
async function allPages<Item>(
  path: string,
  params: QueryParams = {},
  cursor: string | undefined = undefined,
  pages = LIST_MAX_PAGES,
): Promise<Item[]> {
  const page = await get<Page<Item>>(path, { ...params, cursor, limit: LIST_PAGE_SIZE });
  const next = page.pageInfo.nextCursor;
  return next && pages > 1
    ? [...page.items, ...(await allPages<Item>(path, params, next, pages - 1))]
    : page.items;
}

// Credit movements, most recent first: a full page may have older entries, read before its last.
export function useLedger(id: string) {
  return useInfiniteQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'ledger'],
    queryFn: ({ pageParam }) =>
      get<{ items: LedgerEntry[] }>(`${organizationPath(id)}/ledger`, { before: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.items.length === LEDGER_PAGE_SIZE ? last.items.at(-1)?.createdAt : undefined,
  });
}

// What happened to an organization, newest first, a page at a time.
export function useActivity(id: string, filter: ActivityFilter) {
  return useInfiniteQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'activity', filter],
    queryFn: ({ pageParam }) =>
      get<Page<OrganizationActivity>>(`${organizationPath(id)}/activity`, {
        cursor: pageParam,
        categories: filter === 'ALL' ? undefined : filter,
      }),
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
  });
}

// The catalog the commerce sheet sells from: products, groups and markets.
export function useCatalog() {
  return useQuery({
    queryKey: CUSTOMERS_KEYS.catalog,
    queryFn: async () => {
      const [products, groups, markets] = await Promise.all([
        get<{ items: CatalogProduct[] }>(CUSTOMERS_API.catalogProducts),
        get<{ items: CatalogGroup[] }>(CUSTOMERS_API.catalogGroups),
        get<{ items: CatalogMarket[] }>(CUSTOMERS_API.catalogMarkets),
      ]);
      return { products: products.items, groups: groups.items, markets: markets.items };
    },
  });
}

// The products alone, for the sales lists' product filter.
export function useCatalogProducts() {
  return useQuery({
    queryKey: [...CUSTOMERS_KEYS.catalog, 'products'],
    queryFn: async () =>
      (await get<{ items: CatalogProduct[] }>(CUSTOMERS_API.catalogProducts)).items,
  });
}

// After a sale, a change, a cancel or a refund: what the organization has, its credits and its
// ledger change, and so do the sales lists.
function useCommerceRefresh() {
  const client = useQueryClient();
  return async (organizationId: string) => {
    await Promise.all([
      client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.organization(organizationId) }),
      client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.organizations }),
      client.invalidateQueries({ queryKey: SALES_KEYS.root }),
    ]);
  };
}

export function useSubscribe(organizationId: string) {
  const refresh = useCommerceRefresh();
  return useMutation({
    mutationFn: (input: CommerceSaleInput) =>
      post<CustomerSubscription>(`${organizationPath(organizationId)}/subscriptions`, input),
    onSuccess: () => refresh(organizationId),
  });
}

export function useRecordPurchase(organizationId: string) {
  const refresh = useCommerceRefresh();
  return useMutation({
    mutationFn: (input: CommerceSaleInput) =>
      post<CustomerPurchase>(`${organizationPath(organizationId)}/purchases`, input),
    onSuccess: () => refresh(organizationId),
  });
}

export function useChangeSubscription(organizationId: string) {
  const refresh = useCommerceRefresh();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SubscriptionChangeInput }) =>
      patch<CustomerSubscription>(
        `${CUSTOMERS_API.subscriptions}/${encodeURIComponent(id)}`,
        input,
      ),
    onSuccess: () => refresh(organizationId),
  });
}

export function useCancelSubscription() {
  const refresh = useCommerceRefresh();
  return useMutation({
    mutationFn: ({ id, effective }: { id: string; effective: CancelTiming }) =>
      post<CustomerSubscription>(
        `${CUSTOMERS_API.subscriptions}/${encodeURIComponent(id)}/cancel`,
        { effective },
      ),
    onSuccess: (subscription) => refresh(subscription.organizationId),
  });
}

// Refunds a purchase: what it gives stops; no money moves.
export function useRefundPurchase() {
  const refresh = useCommerceRefresh();
  return useMutation({
    mutationFn: (id: string) =>
      post<CustomerPurchase>(`${CUSTOMERS_API.purchases}/${encodeURIComponent(id)}/refund`),
    onSuccess: (purchase) => refresh(purchase.organizationId),
  });
}

// Offers credits by hand; they repay any debt first. The answer is the new credits.
export function useGrantCredits(organizationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreditGrantInput) =>
      post<OrganizationCredits>(`${organizationPath(organizationId)}/credit-grants`, input),
    onSuccess: async (credits) => {
      client.setQueryData([...CUSTOMERS_KEYS.organization(organizationId), 'credits'], credits);
      await client.invalidateQueries({
        queryKey: [...CUSTOMERS_KEYS.organization(organizationId), 'ledger'],
      });
    },
  });
}

// Sets or removes an organization's logo (ADR-026). Everything that shows it reads again: its own
// reads, the organizations list and the accounts' memberships.
function useLogoRefresh() {
  const client = useQueryClient();
  return (organizationId: string) =>
    Promise.all([
      client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.organization(organizationId) }),
      client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.organizations }),
      client.invalidateQueries({ queryKey: ['customers', 'account'] }),
    ]);
}

export function useUploadOrganizationLogo(organizationId: string) {
  const refresh = useLogoRefresh();
  return useMutation({
    mutationFn: (image: File) => put<void>(`${organizationPath(organizationId)}/logo`, image),
    onSuccess: () => refresh(organizationId),
  });
}

export function useRemoveOrganizationLogo(organizationId: string) {
  const refresh = useLogoRefresh();
  return useMutation({
    mutationFn: () => del<void>(`${organizationPath(organizationId)}/logo`),
    onSuccess: () => refresh(organizationId),
  });
}

// Deletes the organization for every member (#513): its data and payment history are kept. The
// lists are read again; the page leaves the detail before it is dropped.
export function useDeleteOrganization(organizationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => del<void>(organizationPath(organizationId)),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.organizations }),
        client.invalidateQueries({ queryKey: ['customers', 'account'] }),
      ]);
    },
  });
}

// A short-lived link to the provider's customer portal of an organization (#519): it acts as the
// customer until it expires.
export function useCreatePortalLink(organizationId: string) {
  return useMutation({
    mutationFn: () =>
      post<{ url: string }>(
        `${CUSTOMERS_API.billingOrganizations}/${encodeURIComponent(organizationId)}/portal`,
      ),
  });
}

// Renames a team organization (#521); a personal one has no name. The page and the lists that
// name it are read again.
export function useRenameOrganization(organizationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      patch<OrganizationDetail>(organizationPath(organizationId), { name }),
    onSuccess: async (organization) => {
      client.setQueryData(
        [...CUSTOMERS_KEYS.organization(organizationId), 'summary'],
        organization,
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.organizations }),
        client.invalidateQueries({ queryKey: ['customers', 'account'] }),
      ]);
    },
  });
}

// Withdraws the cancellation of a subscription set to end (#520): it renews again.
export function useResumeSubscription() {
  const refresh = useCommerceRefresh();
  return useMutation({
    mutationFn: (id: string) =>
      post<CustomerSubscription>(`${CUSTOMERS_API.subscriptions}/${encodeURIComponent(id)}/resume`),
    onSuccess: (subscription) => refresh(subscription.organizationId),
  });
}

// An organization's members, managed by an admin (#531): a role changed, a member removed, the
// ownership handed to another member. Its members, figures and the accounts' memberships are read
// again.
function useMembersRefresh(organizationId: string) {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: CUSTOMERS_KEYS.organization(organizationId) }),
      client.invalidateQueries({ queryKey: ['customers', 'account'] }),
    ]);
}

function membershipPath(organizationId: string, membershipId: string): string {
  return `${organizationPath(organizationId)}/members/${encodeURIComponent(membershipId)}`;
}

export function useChangeMemberRole(organizationId: string) {
  const refresh = useMembersRefresh(organizationId);
  return useMutation({
    mutationFn: ({ membershipId, roleId }: { membershipId: string; roleId: string }) =>
      patch<void>(membershipPath(organizationId, membershipId), { roleId }),
    onSuccess: refresh,
  });
}

export function useRemoveMember(organizationId: string) {
  const refresh = useMembersRefresh(organizationId);
  return useMutation({
    mutationFn: (membershipId: string) => del<void>(membershipPath(organizationId, membershipId)),
    onSuccess: refresh,
  });
}

export function useTransferOwnership(organizationId: string) {
  const refresh = useMembersRefresh(organizationId);
  return useMutation({
    mutationFn: (input: { membershipId: string; previousOwnerRoleId: string }) =>
      post<void>(`${organizationPath(organizationId)}/ownership-transfer`, input),
    onSuccess: refresh,
  });
}

// An organization's usage over a span, per meter (#534): quantity, credits and lines, read whole.
export function useOrganizationUsage(id: string, span: UsageSpan | undefined) {
  return useQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'usage', span?.from, span?.to],
    queryFn: () =>
      allPages<UsageTotal>(`${organizationPath(id)}/usage`, {
        from: span?.from,
        to: span?.to,
        groupBy: 'meter',
      }),
    enabled: span !== undefined,
  });
}

// An organization's usage events, most recent first (#534): a full page may have older ones, read
// before its last.
export function useOrganizationUsageEvents(id: string) {
  return useInfiniteQuery({
    queryKey: [...CUSTOMERS_KEYS.organization(id), 'usage-events'],
    queryFn: ({ pageParam }) =>
      get<{ items: OrganizationUsageEvent[] }>(`${organizationPath(id)}/usage-events`, {
        before: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.items.length === USAGE_EVENTS_PAGE_SIZE ? last.items.at(-1)?.recordedAt : undefined,
  });
}
