import { CatalogInvalidError } from '../domain/errors.js';
import type { Market } from '../domain/market.js';
import type { MarketRepository } from './catalog.types.js';

// A country belongs to one active market at most.
export async function assertCountriesFree(
  markets: MarketRepository,
  market: Market,
): Promise<void> {
  if (!market.active) {
    return;
  }
  const others = (await markets.list()).filter(
    (candidate) => candidate.id !== market.id && candidate.active,
  );
  const shared = market.countries.filter((country) =>
    others.some((other) => other.countries.includes(country)),
  );
  if (shared.length > 0) {
    throw new CatalogInvalidError(`Countries already in another market: ${shared.join(', ')}`);
  }
}
