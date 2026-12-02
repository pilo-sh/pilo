import { generateId } from '@pilo/ids';
import { PRICE_ID_PREFIX } from '../domain/catalog.constants.js';
import { MarketNotFoundError, ProductNotFoundError } from '../domain/errors.js';
import { Price } from '../domain/price.js';
import { assertCadenceFree } from './price-cadence.js';
import type {
  AddPriceInput,
  Clock,
  MarketRepository,
  ProductRepository,
  PriceRepository,
  PriceView,
} from './catalog.types.js';

// A price for a market, or the default price (no market). A market price is a commercial
// decision: Platform never converts currencies.
export class AddPrice {
  constructor(
    private readonly products: ProductRepository,
    private readonly prices: PriceRepository,
    private readonly markets: MarketRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: AddPriceInput): Promise<PriceView> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const market = input.marketKey ? await this.markets.findByKey(input.marketKey) : null;
    if (input.marketKey && !market) {
      throw new MarketNotFoundError();
    }
    const { productKey: _productKey, marketKey: _marketKey, ...price } = input;
    const created = Price.create({
      id: generateId(PRICE_ID_PREFIX),
      productId: product.id,
      marketId: market?.id ?? null,
      ...price,
      now: this.clock(),
    });
    await assertCadenceFree(this.prices, created);
    await this.prices.insert(created);
    return { price: created, market };
  }
}
