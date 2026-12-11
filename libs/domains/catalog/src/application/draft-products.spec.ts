import { describe, expect, it } from 'vitest';
import { Market } from '../domain/market.js';
import { priceRefusal } from '../domain/price.js';
import { AddPrice } from './add-price.js';
import type { ProductChanges } from './catalog.types.js';
import { CreateProduct } from './create-product.js';
import { DeleteProduct } from './delete-product.js';
import { DraftProducts } from './draft-products.js';
import {
  InMemoryGroups,
  InMemoryMarkets,
  InMemoryPrices,
  InMemoryProducts,
  InMemoryRevisions,
} from './testing.js';
import { sellableProduct } from './sellable-product.js';
import { UpdatePrice } from './update-price.js';

const now = new Date('2026-12-10T10:00:00Z');
const clock = () => now;
const MONTHLY = {
  type: 'recurring' as const,
  amount: 2900,
  currency: 'EUR',
  interval: 'month' as const,
  intervalCount: 1,
};

async function setup() {
  const revisions = new InMemoryRevisions();
  const products = new InMemoryProducts(revisions);
  revisions.products = products;
  const prices = new InMemoryPrices();
  const groups = new InMemoryGroups(products);
  const markets = new InMemoryMarkets();
  await markets.insert(
    Market.create({
      id: 'mkt_eu',
      key: 'eu',
      name: 'Europe',
      countries: ['FR'],
      currency: 'EUR',
      now,
    }),
  );
  const changed: string[] = [];
  const changes: ProductChanges = {
    productChanged: async (productId) => {
      changed.push(productId);
    },
  };
  const createProduct = new CreateProduct(products, revisions, groups, clock);
  const addPrice = new AddPrice(products, prices, markets, clock);
  const deleteProduct = new DeleteProduct(products, changes);
  const updatePrice = new UpdatePrice(prices, markets, clock, changes);
  return {
    products,
    revisions,
    prices,
    changed,
    createProduct,
    drafts: new DraftProducts({ products, createProduct, addPrice, deleteProduct, updatePrice }),
  };
}

describe('products another domain drafts in the catalog (#437)', () => {
  it('creates a product that is not offered, with nothing granted, through the catalog’s rules', async () => {
    const { drafts, products, revisions } = await setup();
    const drafted = await drafts.createProduct({
      key: 'pro-plan',
      name: ' Pro plan ',
      kind: 'plan',
    });
    expect(drafted).toEqual({
      created: true,
      productId: expect.stringMatching(/^prd_/),
      key: 'pro-plan',
    });
    if (!drafted.created) {
      return;
    }
    expect(products.rows.get(drafted.productId)).toMatchObject({
      key: 'pro-plan',
      name: 'Pro plan',
      kind: 'plan',
      active: false,
      groupId: null,
      visibility: 'PUBLIC',
      currentRevision: 1,
      metadata: {},
    });
    const [revision] = await revisions.listForProduct(drafted.productId);
    expect(revision).toMatchObject({ number: 1, entitlements: [], allocations: [] });
    expect(await drafts.product({ productId: drafted.productId })).toEqual({
      productId: drafted.productId,
      key: 'pro-plan',
    });
    expect(await drafts.product({ productId: 'prd_unknown' })).toBeNull();
  });

  it('answers what the catalog refuses as a reason, never an error', async () => {
    const { drafts } = await setup();
    await drafts.createProduct({ key: 'pro', name: 'Pro', kind: 'plan' });
    expect(await drafts.createProduct({ key: 'pro', name: 'Other', kind: 'plan' })).toEqual({
      created: false,
      reason: 'KEY_TAKEN',
    });
    for (const input of [
      { key: 'has spaces', name: 'Pro', kind: 'plan' },
      { key: 'x'.repeat(51), name: 'Pro', kind: 'plan' },
      { key: 'fine', name: '   ', kind: 'plan' },
      { key: 'fine', name: 'x'.repeat(101), kind: 'plan' },
      { key: 'fine', name: 'Pro', kind: 'bundle' },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      expect(await drafts.createProduct(input)).toEqual({ created: false, reason: 'INVALID' });
    }
  });

  it('adds prices under the rules of any catalog price', async () => {
    const { drafts, prices } = await setup();
    const drafted = await drafts.createProduct({ key: 'pro', name: 'Pro', kind: 'plan' });
    if (!drafted.created) {
      throw new Error('not drafted');
    }
    const { productId } = drafted;
    const added = await drafts.addPrice({ productId, marketKey: null, ...MONTHLY });
    expect(added).toEqual({ added: true, priceId: expect.stringMatching(/^prc_/) });
    if (!added.added) {
      return;
    }
    expect(prices.rows.get(added.priceId)).toMatchObject({
      productId,
      marketId: null,
      ...MONTHLY,
      active: true,
      trialDays: null,
      metadata: {},
    });
    // One active price per product, market and cadence.
    expect(await drafts.addPrice({ productId, marketKey: null, ...MONTHLY, amount: 1900 })).toEqual(
      { added: false, reason: 'CADENCE_TAKEN' },
    );
    expect(await drafts.addPrice({ productId, marketKey: 'eu', ...MONTHLY, amount: 1900 })).toEqual(
      { added: true, priceId: expect.any(String) },
    );
    expect(await drafts.addPrice({ productId, marketKey: 'mars', ...MONTHLY })).toEqual({
      added: false,
      reason: 'MARKET_NOT_FOUND',
    });
    expect(
      await drafts.addPrice({ productId, marketKey: null, ...MONTHLY, intervalCount: 13 }),
    ).toEqual({ added: false, reason: 'INVALID' });
    expect(
      await drafts.addPrice({ productId: 'prd_unknown', marketKey: null, ...MONTHLY }),
    ).toEqual({ added: false, reason: 'PRODUCT_NOT_FOUND' });
  });

  it('makes nothing purchasable: a drafted product is not sold until the admin activates it', async () => {
    const { drafts, products, revisions, prices } = await setup();
    const drafted = await drafts.createProduct({ key: 'pro', name: 'Pro', kind: 'plan' });
    if (!drafted.created) {
      throw new Error('not drafted');
    }
    const added = await drafts.addPrice({
      productId: drafted.productId,
      marketKey: null,
      ...MONTHLY,
    });
    if (!added.added) {
      throw new Error('not added');
    }
    await expect(
      sellableProduct(
        { products, revisions, prices },
        { productKey: 'pro', priceId: added.priceId, priceType: 'recurring' },
      ),
    ).rejects.toThrow('This product is no longer offered');
  });

  it('takes back a product drafted a moment ago, never one that was sold', async () => {
    const { drafts, products, changed } = await setup();
    const drafted = await drafts.createProduct({ key: 'pro', name: 'Pro', kind: 'plan' });
    const kept = await drafts.createProduct({ key: 'team', name: 'Team', kind: 'plan' });
    if (!drafted.created || !kept.created) {
      throw new Error('not drafted');
    }
    await drafts.discardProduct({ productId: drafted.productId });
    expect(products.rows.has(drafted.productId)).toBe(false);
    expect(changed).toEqual([drafted.productId]);
    products.sold.add(kept.productId);
    await drafts.discardProduct({ productId: kept.productId });
    expect(products.rows.has(kept.productId)).toBe(true);
    // Gone already: nothing to do.
    await drafts.discardProduct({ productId: 'prd_unknown' });
  });

  it('withdraws a price drafted a moment ago, which frees its cadence', async () => {
    const { drafts, prices } = await setup();
    const drafted = await drafts.createProduct({ key: 'pro', name: 'Pro', kind: 'plan' });
    if (!drafted.created) {
      throw new Error('not drafted');
    }
    const { productId } = drafted;
    const added = await drafts.addPrice({ productId, marketKey: null, ...MONTHLY });
    if (!added.added) {
      throw new Error('not added');
    }
    await drafts.withdrawPrice({ priceId: added.priceId });
    expect(prices.rows.get(added.priceId)!.active).toBe(false);
    expect(await drafts.addPrice({ productId, marketKey: null, ...MONTHLY })).toMatchObject({
      added: true,
    });
    await drafts.withdrawPrice({ priceId: 'prc_unknown' });
  });

  it('says which field of a price the catalog refuses, with the rule Price.create applies', async () => {
    const { drafts } = await setup();
    expect(drafts.priceRefusal(MONTHLY)).toBeNull();
    expect(
      drafts.priceRefusal({ ...MONTHLY, type: 'one_time', interval: null, amount: 0 }),
    ).toBeNull();
    expect(drafts.priceRefusal({ ...MONTHLY, intervalCount: 12 })).toBeNull();
    const field = (overrides: Partial<Parameters<typeof priceRefusal>[0]>) =>
      drafts.priceRefusal({ ...MONTHLY, ...overrides })?.field;
    expect(field({ amount: 29.5 })).toBe('amount');
    expect(field({ amount: -1 })).toBe('amount');
    expect(field({ amount: 100_000_000_01 })).toBe('amount');
    expect(field({ currency: 'eur' })).toBe('currency');
    expect(field({ currency: 'USDC' })).toBe('currency');
    expect(field({ interval: null })).toBe('interval');
    expect(field({ type: 'one_time' })).toBe('interval');
    expect(field({ interval: 'week' as never })).toBe('interval');
    expect(field({ intervalCount: 13 })).toBe('intervalCount');
    expect(field({ intervalCount: 0 })).toBe('intervalCount');
  });

  it('still creates a product offered at once for every other caller', async () => {
    const { createProduct } = await setup();
    const { product } = await createProduct.execute({
      key: 'pro',
      name: 'Pro',
      kind: 'plan',
      entitlements: [],
      allocations: [],
    });
    expect(product.active).toBe(true);
  });
});
