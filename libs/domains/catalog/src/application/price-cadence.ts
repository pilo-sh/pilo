import { PriceCadenceTakenError } from '../domain/errors.js';
import type { Price } from '../domain/price.js';
import type { PriceRepository } from './catalog.types.js';

// One active price per product, market (or default) and cadence: resolution stays deterministic.
export async function assertCadenceFree(prices: PriceRepository, price: Price): Promise<void> {
  const taken = (await prices.listForProduct(price.productId)).some(
    (candidate) =>
      candidate.id !== price.id &&
      candidate.active &&
      candidate.marketId === price.marketId &&
      candidate.cadence === price.cadence,
  );
  if (taken) {
    throw new PriceCadenceTakenError();
  }
}
