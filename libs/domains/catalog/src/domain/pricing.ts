import type { Market } from './market.js';
import type { Price } from './price.js';

// The prices a product is sold at on a market, one per cadence (docs/CATALOG.md → Prix par
// marché): the market's active price for the cadence, else the active default price for the
// cadence when its currency is the market's (a pricing page never mixes currencies by
// accident), else the cadence is unavailable. Without a market, default prices only. A product
// with no resolved cadence is unavailable on the market.
export function resolvePrices(prices: Price[], market: Market | null): Price[] {
  const active = prices.filter((price) => price.active);
  const cadences = [...new Set(active.map((price) => price.cadence))].toSorted();
  return cadences.flatMap((cadence) => {
    const ofCadence = active.filter((price) => price.cadence === cadence);
    const fallback = ofCadence.find((price) => price.marketId === null);
    if (market === null) {
      return fallback ? [fallback] : [];
    }
    const specific = ofCadence.find((price) => price.marketId === market.id);
    if (specific) {
      return [specific];
    }
    return fallback && fallback.currency === market.currency ? [fallback] : [];
  });
}
