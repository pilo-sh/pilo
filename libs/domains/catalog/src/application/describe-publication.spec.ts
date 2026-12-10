import { describe, expect, it } from 'vitest';
import { AddPrice } from './add-price.js';
import type { ProductChanges } from './catalog.types.js';
import { CreateProduct } from './create-product.js';
import { DeleteProduct } from './delete-product.js';
import { DeleteProductTranslation } from './delete-product-translation.js';
import { DescribePublication } from './describe-publication.js';
import { PublishRevision } from './publish-revision.js';
import { PutProductTranslation } from './put-product-translation.js';
import {
  InMemoryCatalogSettings,
  InMemoryGroups,
  InMemoryMarkets,
  InMemoryPrices,
  InMemoryProducts,
  InMemoryRevisions,
  InMemoryTranslations,
} from './testing.js';
import { UpdatePrice } from './update-price.js';
import { UpdateProduct } from './update-product.js';

const now = new Date('2026-12-10T10:00:00Z');
const clock = () => now;

function setup() {
  const revisions = new InMemoryRevisions();
  const products = new InMemoryProducts(revisions);
  revisions.products = products;
  const prices = new InMemoryPrices();
  const groups = new InMemoryGroups(products);
  const markets = new InMemoryMarkets();
  const translations = new InMemoryTranslations();
  const settings = new InMemoryCatalogSettings();
  // What other domains are told changed.
  const changed: string[] = [];
  const changes: ProductChanges = {
    productChanged: async (productId) => {
      changed.push(productId);
    },
  };
  return {
    changed,
    settings,
    createProduct: new CreateProduct(products, revisions, groups, clock),
    addPrice: new AddPrice(products, prices, markets, clock),
    updateProduct: new UpdateProduct(products, groups, clock, changes),
    updatePrice: new UpdatePrice(prices, markets, clock, changes),
    deleteProduct: new DeleteProduct(products, changes),
    publishRevision: new PublishRevision(products, revisions, clock, changes),
    translate: new PutProductTranslation(
      products,
      revisions,
      translations,
      settings,
      clock,
      changes,
    ),
    untranslate: new DeleteProductTranslation(products, revisions, translations, changes),
    describe: new DescribePublication({ products, revisions, translations, prices, settings }),
  };
}

const content = (name: string, shortDescription: string | null = null) => ({
  name,
  shortDescription,
  description: null,
  highlights: [],
});

describe('what a payment provider is told of the catalog (#437)', () => {
  it('describes a product with every price of it, in the default locale', async () => {
    const context = setup();
    const { product } = await context.createProduct.execute({
      key: 'pro',
      name: 'Pro (internal)',
      kind: 'plan',
      entitlements: [],
      allocations: [],
    });
    const monthly = await context.addPrice.execute({
      productKey: 'pro',
      type: 'recurring',
      amount: 3900,
      currency: 'EUR',
      interval: 'month',
    });
    const pack = await context.addPrice.execute({
      productKey: 'pro',
      type: 'one_time',
      amount: 2000,
      currency: 'EUR',
    });
    // Without a translation, the product's own name and no description.
    expect(await context.describe.product({ productId: product.id })).toEqual({
      productId: product.id,
      name: 'Pro (internal)',
      description: null,
      active: true,
      prices: [monthly.price.toState(), pack.price.toState()],
    });
    await context.translate.execute({
      productKey: 'pro',
      revision: 1,
      locale: 'fr',
      content: content('Pro, en français', 'Tout Pro'),
    });
    await context.translate.execute({
      productKey: 'pro',
      revision: 1,
      locale: 'en',
      content: content('Pro', 'Everything in Pro'),
    });
    expect(await context.describe.productOfPrice({ priceId: pack.price.id })).toMatchObject({
      productId: product.id,
      name: 'Pro',
      description: 'Everything in Pro',
    });
    expect(await context.describe.products()).toHaveLength(1);
    expect(await context.describe.product({ productId: 'prd_unknown' })).toBeNull();
    expect(await context.describe.productOfPrice({ priceId: 'prc_unknown' })).toBeNull();
  });

  it('tells other domains when a product, a price or its description changes', async () => {
    const context = setup();
    const { product } = await context.createProduct.execute({
      key: 'pro',
      name: 'Pro',
      kind: 'plan',
      entitlements: [],
      allocations: [],
    });
    const { price } = await context.addPrice.execute({
      productKey: 'pro',
      type: 'recurring',
      amount: 3900,
      currency: 'EUR',
      interval: 'month',
    });
    // Creating a product or a price changes nothing that exists elsewhere yet.
    expect(context.changed).toEqual([]);
    await context.updateProduct.execute({ productKey: 'pro', name: 'Pro+' });
    await context.updatePrice.execute({ priceId: price.id, active: false });
    const translation = { productKey: 'pro', revision: 1, locale: 'en' };
    await context.translate.execute({ ...translation, content: content('Pro plus') });
    await context.untranslate.execute(translation);
    await context.publishRevision.execute({ productKey: 'pro', entitlements: [], allocations: [] });
    await context.deleteProduct.execute({ productKey: 'pro' });
    expect(context.changed).toEqual(Array.from({ length: 6 }, () => product.id));
  });
});
