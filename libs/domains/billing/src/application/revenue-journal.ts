import { generateId } from '@pilo/ids';
import { REVENUE_ENTRY_ID_PREFIX } from '../domain/billing.constants.js';
import type {
  ComparablePrice,
  RevenueEntryDraft,
  RevenueEntryState,
} from '../domain/billing.types.js';
import type { CatalogPrices } from './billing.types.js';

// The catalog prices of these plans, read before billing's lock (never a second connection under
// it): a lookup for the revenue journal's MRR.
export async function pricesOf(
  prices: CatalogPrices,
  priceIds: (string | null | undefined)[],
): Promise<(priceId: string | null) => ComparablePrice | null> {
  const ids = [...new Set(priceIds.filter((id): id is string => Boolean(id)))];
  const found = new Map(
    await Promise.all(ids.map(async (id) => [id, await prices.find(id)] as const)),
  );
  return (priceId) => (priceId ? (found.get(priceId) ?? null) : null);
}

export function revenueEntries(drafts: RevenueEntryDraft[]): RevenueEntryState[] {
  return drafts.map((draft) => ({ id: generateId(REVENUE_ENTRY_ID_PREFIX), ...draft }));
}
