import { describe, expect, it } from 'vitest';
import { IMPORT_SELECTION_MAX } from '../domain/billing.constants.js';
import type {
  ProviderCatalogPrice,
  ProviderCatalogProduct,
  ProviderPriceShape,
} from '../domain/billing.types.js';
import {
  BillingInvalidError,
  BillingNotConfiguredError,
  CatalogEntryRefusedError,
  PriceMismatchError,
  PriceTaxBehaviorMismatchError,
  ProviderCredentialsInsufficientError,
  ProviderPriceNotFoundError,
  ProviderUnavailableError,
} from '../domain/errors.js';
import type { PriceMapping } from '../domain/price-mapping.js';
import { ConfigureBillingProvider } from './configure-billing-provider.js';
import { ImportProviderCatalog } from './import-provider-catalog.js';
import { ListProviderCatalog } from './list-provider-catalog.js';
import { ProviderAccess } from './provider-access.js';
import { comparableOf, importedProductKeys } from './provider-catalog.js';
import { PublishCatalogPrices } from './publish-catalog-prices.js';
import { PutPriceMapping } from './put-price-mapping.js';
import { RequestProviderProductSync, SyncProviderProduct } from './sync-provider-product.js';
import { TaxHandlingSettings } from './tax-handling.js';
import {
  FakeCipher,
  FakeProviderWorld,
  InMemoryCatalogDrafts,
  InMemoryCatalogPrices,
  InMemoryCatalogPublications,
  InMemoryImportedProducts,
  InMemoryPriceMappings,
  InMemoryProductTaxCodes,
  InMemoryProviderConfigurations,
  InMemoryProviderProducts,
  RecordingQueue,
} from './testing.js';

const now = new Date('2026-12-10T10:00:00Z');
const clock = () => now;
const SAAS = 'txcd_10103001';

const price = (
  externalPriceId: string,
  overrides: Partial<ProviderCatalogPrice> = {},
): ProviderCatalogPrice => ({
  externalPriceId,
  type: 'recurring',
  amount: 2900,
  currency: 'EUR',
  interval: 'month',
  intervalCount: 1,
  active: true,
  taxBehavior: 'unspecified',
  createdByPilo: false,
  shape: null,
  ...overrides,
});
const oneTime = (externalPriceId: string, overrides: Partial<ProviderCatalogPrice> = {}) =>
  price(externalPriceId, { type: 'one_time', interval: null, amount: 2000, ...overrides });
const product = (
  externalProductId: string,
  name: string,
  prices: ProviderCatalogPrice[],
  overrides: Partial<ProviderCatalogProduct> = {},
): ProviderCatalogProduct => ({
  externalProductId,
  name,
  description: null,
  active: true,
  taxCode: null,
  createdByPilo: false,
  prices,
  ...overrides,
});

// A selection of provider prices to import.
const select = (externalProductId: string, ...externalPriceIds: string[]) => ({
  externalProductId,
  prices: externalPriceIds.map((externalPriceId) => ({ externalPriceId })),
});

// An account that sold before Pilo: Pro (monthly and yearly) and a credit pack; an instance
// connected to it, its catalog empty.
async function setup() {
  const configurations = new InMemoryProviderConfigurations();
  const world = new FakeProviderWorld();
  world.accounts.set('sk_acme', 'acct_acme').set('sk_other', 'acct_other');
  const cipher = new FakeCipher();
  const access = new ProviderAccess(configurations, world, cipher);
  const mappings = new InMemoryPriceMappings();
  const products = new InMemoryProviderProducts();
  const taxCodes = new InMemoryProductTaxCodes();
  const imported = new InMemoryImportedProducts();
  const publications = new InMemoryCatalogPublications();
  const catalogPrices = new InMemoryCatalogPrices();
  const catalog = new InMemoryCatalogDrafts(publications, catalogPrices);
  const queue = new RecordingQueue();
  const connect = (apiSecret: string, key: string) =>
    new ConfigureBillingProvider(configurations, world, cipher, clock).execute({
      key,
      provider: 'stripe',
      apiSecret,
      webhookSecret: 'whsec',
    });
  world.catalog.push(
    product(
      'prod_pro',
      'Pro plan',
      [price('price_monthly'), price('price_yearly', { amount: 29_000, interval: 'year' })],
      { description: 'Everything in Pro', taxCode: SAAS },
    ),
    product('prod_pack', '5000 credits', [oneTime('price_pack')]),
  );
  const stores = { mappings, products, taxCodes };
  const importer = new ImportProviderCatalog({
    access,
    imported,
    catalog,
    catalogPrices,
    publications,
    ...stores,
    clock,
  });
  return {
    world,
    configurations,
    mappings,
    products,
    taxCodes,
    imported,
    publications,
    catalogPrices,
    catalog,
    queue,
    connect,
    importer,
    configuration: () => configurations.rows.find((row) => row.active)!,
    list: new ListProviderCatalog({ access, mappings, imported, products, catalog, publications }),
    link: new PutPriceMapping(access, mappings, catalogPrices, clock),
    publish: new PublishCatalogPrices({ access, catalog: publications, ...stores, clock }),
    tax: new TaxHandlingSettings({
      access,
      configurations,
      catalog: publications,
      ...stores,
      clock,
    }),
    requestSync: new RequestProviderProductSync(products, queue),
    sync: new SyncProviderProduct({
      configurations,
      registry: world,
      cipher,
      catalog: publications,
      ...stores,
    }),
  };
}

const outcomes = (report: { items: { externalPriceId: string; outcome: string }[] }) =>
  report.items.map((item) => [item.externalPriceId, item.outcome]);
const state = (mapping: PriceMapping | null) => mapping?.toState();

describe('listing what the provider already sells (#437)', () => {
  it('lists the products with their prices, all new and importable', async () => {
    const { connect, list } = await setup();
    await connect('sk_acme', 'stripe-main');
    const page = await list.execute({});
    expect(page.next).toBeNull();
    expect(page.items).toEqual([
      {
        externalProductId: 'prod_pro',
        name: 'Pro plan',
        description: 'Everything in Pro',
        active: true,
        taxCode: SAAS,
        createdByPilo: false,
        catalogProductId: null,
        merchantOfRecordEligible: true,
        prices: [
          {
            ...price('price_monthly'),
            status: 'NEW',
            linkedTo: [],
            importable: true,
            reason: null,
          },
          {
            ...price('price_yearly', { amount: 29_000, interval: 'year' }),
            status: 'NEW',
            linkedTo: [],
            importable: true,
            reason: null,
          },
        ],
      },
      expect.objectContaining({
        externalProductId: 'prod_pack',
        taxCode: null,
        merchantOfRecordEligible: false,
      }),
    ]);
  });

  it('pages through the provider’s list with the place the previous page ended at', async () => {
    const { world, connect, list } = await setup();
    await connect('sk_acme', 'stripe-main');
    world.catalog.push(product('prod_c', 'C', []), product('prod_d', 'D', []));
    const seen: string[] = [];
    let after: string | null = null;
    const sizes: number[] = [];
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- a page is asked with the previous one's place
      const page = await list.execute({ limit: 3, after });
      seen.push(...page.items.map((item) => item.externalProductId));
      sizes.push(page.items.length);
      if (page.next === null) {
        break;
      }
      after = page.next;
    }
    expect(seen).toEqual(['prod_pro', 'prod_pack', 'prod_c', 'prod_d']);
    expect(sizes).toEqual([3, 1]);
    expect(world.catalogPages).toEqual([
      { limit: 3, after: null },
      { limit: 3, after: 'prod_c' },
    ]);
    // A page never asks the provider for more than the cap, and 20 products by default.
    await list.execute({ limit: 500 });
    await list.execute({});
    expect(world.catalogPages.slice(2).map((asked) => asked.limit)).toEqual([50, 20]);
  });

  it('says what the catalog knows of each price: linked, created by Pilo, or new', async () => {
    const { world, connect, list, link, importer, catalogPrices, products, configuration } =
      await setup();
    await connect('sk_acme', 'stripe-main');
    // The pack is linked by hand to a catalog price that says the same thing.
    catalogPrices.prices.set('prc_pack', comparableOf(oneTime('price_pack'))!);
    await link.execute({ catalogPriceId: 'prc_pack', externalPriceId: 'price_pack' });
    // The monthly price is imported.
    await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    // Pilo published a product, one of whose prices lost its mapping; the admin added another
    // price to it by hand at the provider.
    await products.put({
      catalogProductId: 'prd_team',
      providerConfigurationId: configuration().id,
      externalProductId: 'pilo_prd_team',
      createdAt: now,
      updatedAt: now,
    });
    world.catalog.push(
      product(
        'pilo_prd_team',
        'Team',
        [price('price_pilo_1', { createdByPilo: true }), price('price_by_hand', { amount: 100 })],
        { createdByPilo: true },
      ),
    );
    const page = await list.execute({});
    const seen = page.items.flatMap((item) =>
      item.prices.map((listed) => [
        listed.externalPriceId,
        listed.status,
        listed.importable,
        listed.reason,
      ]),
    );
    expect(seen).toEqual([
      ['price_monthly', 'LINKED', false, 'ALREADY_LINKED'],
      ['price_yearly', 'NEW', true, null],
      ['price_pack', 'LINKED', false, 'ALREADY_LINKED'],
      ['price_pilo_1', 'CREATED_BY_PILO', false, 'CREATED_BY_PILO'],
      ['price_by_hand', 'NEW', true, null],
    ]);
    const [pro, pack, team] = page.items;
    // The catalog ids: of the imported price and its product; of the price linked by hand,
    // whose catalog product this fake catalog does not hold.
    expect(pro!.catalogProductId).toBe('prd_imported_1');
    expect(pro!.prices[0]!.linkedTo).toEqual([
      { catalogPriceId: 'prc_imported_2', catalogProductId: 'prd_imported_1' },
    ]);
    expect(pack!.catalogProductId).toBeNull();
    expect(pack!.prices[0]!.linkedTo).toEqual([
      { catalogPriceId: 'prc_pack', catalogProductId: null },
    ]);
    expect(team).toMatchObject({ createdByPilo: true, catalogProductId: 'prd_team' });
  });

  it('gives a reason to every price the catalog cannot hold exactly', async () => {
    const { world, connect, list } = await setup();
    await connect('sk_acme', 'stripe-main');
    const shaped = (shape: ProviderPriceShape, overrides: Partial<ProviderCatalogPrice> = {}) =>
      price(`price_${shape.toLowerCase()}`, { shape, ...overrides });
    world.catalog.length = 0;
    world.catalog.push(
      product('prod_odd', 'Odd', [
        shaped('USAGE_BASED'),
        shaped('TIERED', { amount: null }),
        shaped('QUANTITY_TRANSFORMED'),
        shaped('CUSTOMER_CHOSEN_AMOUNT', { amount: null, type: 'one_time', interval: null }),
        shaped('FRACTIONAL_AMOUNT', { amount: null }),
        shaped('MULTI_CURRENCY'),
        price('price_weekly', { interval: 'week' }),
        price('price_daily', { interval: 'day' }),
        // A period the provider names otherwise.
        price('price_unknown_period', { interval: null }),
        price('price_two_years', { interval: 'year', intervalCount: 2 }),
        price('price_18_months', { intervalCount: 18 }),
        price('price_huge', { amount: 100_000_000_01 }),
        price('price_odd_currency', { currency: 'USDC' }),
        price('price_archived', { active: false }),
        price('price_fine'),
      ]),
      product('prod_archived', 'Archived', [price('price_of_archived')], { active: false }),
    );
    const page = await list.execute({});
    expect(
      page.items.flatMap((item) =>
        item.prices.map((listed) => [listed.externalPriceId, listed.reason]),
      ),
    ).toEqual([
      ['price_usage_based', 'USAGE_BASED'],
      ['price_tiered', 'TIERED'],
      ['price_quantity_transformed', 'QUANTITY_TRANSFORMED'],
      ['price_customer_chosen_amount', 'CUSTOMER_CHOSEN_AMOUNT'],
      ['price_fractional_amount', 'FRACTIONAL_AMOUNT'],
      ['price_multi_currency', 'MULTI_CURRENCY'],
      ['price_weekly', 'INTERVAL_UNSUPPORTED'],
      ['price_daily', 'INTERVAL_UNSUPPORTED'],
      ['price_unknown_period', 'INTERVAL_UNSUPPORTED'],
      ['price_two_years', null],
      ['price_18_months', 'INTERVAL_COUNT_UNSUPPORTED'],
      ['price_huge', 'AMOUNT_UNSUPPORTED'],
      ['price_odd_currency', 'CURRENCY_UNSUPPORTED'],
      ['price_archived', 'PRICE_INACTIVE'],
      ['price_fine', null],
      ['price_of_archived', 'PRODUCT_INACTIVE'],
    ]);
    expect(page.items.flatMap((item) => item.prices).every((listed) => listed.importable)).toBe(
      false,
    );
  });

  it('holds the same rule as the comparison: an importable price always passes it', async () => {
    const { world, connect, list, importer } = await setup();
    await connect('sk_acme', 'stripe-main');
    world.catalog.push(
      product('prod_many', 'Many', [
        price('price_quarter', { intervalCount: 3 }),
        price('price_free', { amount: 0, interval: 'year' }),
        oneTime('price_usd', { currency: 'USD', taxBehavior: 'inclusive' }),
      ]),
    );
    const page = await list.execute({});
    const importable = page.items.flatMap((item) =>
      item.prices
        .filter((listed) => listed.importable)
        .map((listed) => [item.externalProductId, listed.externalPriceId] as const),
    );
    expect(importable).toHaveLength(6);
    // Each on its own market-free product slot: the two monthly cadences of Many differ.
    const report = await importer.execute({
      products: importable.map(([externalProductId, externalPriceId]) =>
        select(externalProductId, externalPriceId),
      ),
    });
    expect(report.items.map((item) => item.outcome)).toEqual(Array(6).fill('IMPORTED'));
  });

  it('marks the prices the tax handling of the configuration would refuse', async () => {
    const { world, connect, list, tax } = await setup();
    await connect('sk_acme', 'stripe-main');
    world.catalog.length = 0;
    world.catalog.push(
      product('prod_tax', 'Tax', [
        price('price_unspecified'),
        price('price_exclusive', { taxBehavior: 'exclusive', interval: 'year' }),
        oneTime('price_inclusive', { taxBehavior: 'inclusive' }),
      ]),
    );
    const reasons = async () =>
      (await list.execute({})).items[0]!.prices.map((listed) => listed.reason);
    // Without a handling, what a price says of tax is not looked at.
    expect(await reasons()).toEqual([null, null, null]);
    await tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' });
    expect(await reasons()).toEqual(['TAX_BEHAVIOR_MISMATCH', null, 'TAX_BEHAVIOR_MISMATCH']);
    await tax.set({ taxHandling: 'merchant_of_record', priceTaxBehavior: 'inclusive' });
    expect(await reasons()).toEqual(['TAX_BEHAVIOR_MISMATCH', 'TAX_BEHAVIOR_MISMATCH', null]);
  });

  it('reports whether a product’s tax code is eligible with the provider as merchant of record', async () => {
    const { world, connect, list } = await setup();
    await connect('sk_acme', 'stripe-main');
    world.catalog.push(product('prod_goods', 'Goods', [], { taxCode: 'txcd_99999999' }));
    const page = await list.execute({});
    expect(page.items.map((item) => [item.taxCode, item.merchantOfRecordEligible])).toEqual([
      [SAAS, true],
      [null, false],
      ['txcd_99999999', false],
    ]);
  });

  it('needs a connected provider, the right to read products, and a provider in reach', async () => {
    const { world, connect, list } = await setup();
    await expect(list.execute({})).rejects.toBeInstanceOf(BillingNotConfiguredError);
    await connect('sk_acme', 'stripe-main');
    world.missingPermissions.set('sk_acme', ['products']);
    await expect(list.execute({})).rejects.toMatchObject({
      constructor: ProviderCredentialsInsufficientError,
      permissions: ['products'],
    });
    world.missingPermissions.clear();
    world.unavailable = true;
    await expect(list.execute({})).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it('reads the active configuration’s account only, with its own mappings', async () => {
    const { world, connect, list, importer } = await setup();
    await connect('sk_acme', 'stripe-main');
    await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    // Another account: the same provider ids there are other objects, nothing is linked.
    await connect('sk_other', 'stripe-other');
    const page = await list.execute({});
    expect(page.items[0]).toMatchObject({ catalogProductId: null });
    expect(page.items[0]!.prices[0]).toMatchObject({ status: 'NEW', importable: true });
    expect(world.catalogPages).toHaveLength(1);
  });
});

describe('importing provider prices into the catalog (#437)', () => {
  it('creates the catalog product and prices, mapped as the admin’s own provider prices', async () => {
    const { world, connect, importer, publications, catalog, mappings, configuration } =
      await setup();
    await connect('sk_acme', 'stripe-main');
    const report = await importer.execute({
      products: [select('prod_pro', 'price_monthly', 'price_yearly')],
    });
    expect(outcomes(report)).toEqual([
      ['price_monthly', 'IMPORTED'],
      ['price_yearly', 'IMPORTED'],
    ]);
    expect(report.products).toEqual([
      {
        externalProductId: 'prod_pro',
        catalogProductId: 'prd_imported_1',
        productKey: 'pro-plan',
        created: true,
        taxCode: SAAS,
        taxCodeRecorded: true,
        merchantOfRecordEligible: true,
      },
    ]);
    // One catalog product for the provider product: not offered, its prices as the provider's.
    expect(publications.rows).toEqual([
      {
        productId: 'prd_imported_1',
        name: 'Pro plan',
        description: null,
        active: false,
        prices: [
          { priceId: 'prc_imported_2', ...comparableOf(price('price_monthly'))! },
          {
            priceId: 'prc_imported_3',
            ...comparableOf(price('price_yearly', { amount: 29_000, interval: 'year' }))!,
          },
        ],
      },
    ]);
    expect(catalog.kinds.get('prd_imported_1')).toBe('plan');
    expect(report.items[0]).toMatchObject({
      externalProductId: 'prod_pro',
      reason: null,
      error: null,
      catalogProductId: 'prd_imported_1',
      catalogPriceId: 'prc_imported_2',
    });
    expect(state(report.items[0]!.mapping)).toEqual({
      catalogPriceId: 'prc_imported_2',
      providerConfigurationId: configuration().id,
      externalPriceId: 'price_monthly',
      origin: 'MANUAL',
      taxBehavior: 'unspecified',
      createdAt: now,
    });
    expect(await mappings.list(configuration().id)).toHaveLength(2);
    // Each price was described once, then read the way a manual link reads it.
    expect(world.catalogPriceReads).toEqual(['price_monthly', 'price_yearly']);
    expect(world.priceReads).toEqual(['price_monthly', 'price_yearly']);
    // Nothing was written at the provider.
    expect(world.publications).toEqual([]);
    expect(world.productUpdates).toEqual([]);
    expect(world.priceActivations).toEqual([]);
  });

  it('creates nothing twice: a second import answers unchanged, without a provider call', async () => {
    const { world, connect, importer, publications, mappings, configuration } = await setup();
    await connect('sk_acme', 'stripe-main');
    const selection = { products: [select('prod_pro', 'price_monthly', 'price_yearly')] };
    const first = await importer.execute(selection);
    world.catalogPriceReads.length = 0;
    world.priceReads.length = 0;
    const again = await importer.execute(selection);
    expect(outcomes(again)).toEqual([
      ['price_monthly', 'UNCHANGED'],
      ['price_yearly', 'UNCHANGED'],
    ]);
    expect(again.items.map((item) => [item.catalogProductId, item.catalogPriceId])).toEqual(
      first.items.map((item) => [item.catalogProductId, item.catalogPriceId]),
    );
    expect(state(again.items[0]!.mapping)).toEqual(state(first.items[0]!.mapping));
    expect(again.products).toEqual([]);
    expect(publications.rows).toHaveLength(1);
    expect(publications.rows[0]!.prices).toHaveLength(2);
    expect(await mappings.list(configuration().id)).toHaveLength(2);
    expect(world.catalogPriceReads).toEqual([]);
    expect(world.priceReads).toEqual([]);
    // The same price twice in one request: the second finds the first.
    const twice = await importer.execute({
      products: [select('prod_pack', 'price_pack', 'price_pack')],
    });
    expect(outcomes(twice)).toEqual([
      ['price_pack', 'IMPORTED'],
      ['price_pack', 'UNCHANGED'],
    ]);
    expect(publications.rows[1]!.prices).toHaveLength(1);
  });

  it('adds a new price of an imported product to the same catalog product', async () => {
    const { world, connect, importer, publications, imported } = await setup();
    await connect('sk_acme', 'stripe-main');
    await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    world.catalog[0]!.prices.push(price('price_quarterly', { amount: 7900, intervalCount: 3 }));
    const report = await importer.execute({
      products: [select('prod_pro', 'price_monthly', 'price_yearly', 'price_quarterly')],
    });
    expect(outcomes(report)).toEqual([
      ['price_monthly', 'UNCHANGED'],
      ['price_yearly', 'IMPORTED'],
      ['price_quarterly', 'IMPORTED'],
    ]);
    expect(report.products).toEqual([
      expect.objectContaining({
        catalogProductId: 'prd_imported_1',
        productKey: 'pro-plan',
        created: false,
      }),
    ]);
    expect(publications.rows).toHaveLength(1);
    expect(publications.rows[0]!.prices).toHaveLength(3);
    expect(imported.rows).toHaveLength(1);
  });

  it('adds a price the admin made under a product Pilo published to that catalog product', async () => {
    const { world, connect, importer, publications, catalog, products, configuration } =
      await setup();
    await connect('sk_acme', 'stripe-main');
    publications.rows.push({
      productId: 'prd_team',
      name: 'Team',
      description: null,
      active: true,
      prices: [],
    });
    catalog.keys.set('prd_team', 'TEAM');
    await products.put({
      catalogProductId: 'prd_team',
      providerConfigurationId: configuration().id,
      externalProductId: 'pilo_prd_team',
      createdAt: now,
      updatedAt: now,
    });
    world.catalog.push(
      product('pilo_prd_team', 'Team', [price('price_by_hand')], {
        createdByPilo: true,
        taxCode: SAAS,
      }),
    );
    const report = await importer.execute({
      products: [select('pilo_prd_team', 'price_by_hand')],
    });
    expect(report.items[0]).toMatchObject({ outcome: 'IMPORTED', catalogProductId: 'prd_team' });
    expect(state(report.items[0]!.mapping)?.origin).toBe('MANUAL');
    // A published product follows its tax code through the tax codes' own route: an import
    // records none for it.
    expect(report.products).toEqual([
      expect.objectContaining({ productKey: 'TEAM', created: false, taxCodeRecorded: false }),
    ]);
    // Its catalog product is gone: nothing can be added to it.
    catalog.keys.delete('prd_team');
    world.catalog.at(-1)!.prices.push(price('price_later', { interval: 'year' }));
    const gone = await importer.execute({ products: [select('pilo_prd_team', 'price_later')] });
    expect(gone.items[0]).toMatchObject({ outcome: 'FAILED' });
    expect((gone.items[0]!.error as Error).name).toBe('CatalogProductNotFoundError');
  });

  it('reports each price on its own: a failure or a skip never stops the others', async () => {
    const { world, connect, importer, publications, mappings, configuration, catalog } =
      await setup();
    await connect('sk_acme', 'stripe-main');
    world.catalog[0]!.prices.push(
      // A second monthly price: the catalog holds one active price per market and cadence.
      price('price_monthly_legacy', { amount: 1900 }),
      price('price_metered', { shape: 'USAGE_BASED' }),
    );
    const report = await importer.execute({
      products: [
        select(
          'prod_pro',
          'price_monthly',
          'price_monthly_legacy',
          'price_metered',
          'price_missing',
          'price_pack',
          'price_yearly',
        ),
        select('prod_pack', 'price_pack'),
      ],
    });
    expect(
      report.items.map((item) => [
        item.externalPriceId,
        item.outcome,
        item.reason,
        item.error === null ? null : (item.error as Error).constructor.name,
      ]),
    ).toEqual([
      ['price_monthly', 'IMPORTED', null, null],
      ['price_monthly_legacy', 'FAILED', null, 'CatalogEntryRefusedError'],
      ['price_metered', 'SKIPPED', 'USAGE_BASED', null],
      ['price_missing', 'FAILED', null, 'ProviderPriceNotFoundError'],
      // A price of another product than the one it was selected under.
      ['price_pack', 'FAILED', null, 'ProviderPriceNotFoundError'],
      ['price_yearly', 'IMPORTED', null, null],
      ['price_pack', 'IMPORTED', null, null],
    ]);
    expect(report.items[1]!.error).toMatchObject({ reason: 'PRICE_CADENCE_TAKEN' });
    expect(report.items[1]!.error).toBeInstanceOf(CatalogEntryRefusedError);
    expect(report.items[3]!.error).toBeInstanceOf(ProviderPriceNotFoundError);
    // What failed or was skipped left nothing: two prices under Pro, one under the pack.
    expect(publications.rows.map((row) => row.prices.length)).toEqual([2, 1]);
    expect(await mappings.list(configuration().id)).toHaveLength(3);
    // The legacy price fits another market of the same product.
    catalog.markets.add('legacy');
    const market = await importer.execute({
      products: [
        {
          externalProductId: 'prod_pro',
          prices: [
            { externalPriceId: 'price_monthly_legacy', marketKey: 'nowhere' },
            { externalPriceId: 'price_monthly_legacy', marketKey: 'legacy' },
          ],
        },
      ],
    });
    expect(outcomes(market)).toEqual([
      ['price_monthly_legacy', 'FAILED'],
      ['price_monthly_legacy', 'IMPORTED'],
    ]);
    expect(market.items[0]!.error).toMatchObject({ reason: 'MARKET_NOT_FOUND' });
    expect(catalog.priceMarkets.get(market.items[1]!.catalogPriceId!)).toBe('legacy');
  });

  it('takes back the product it created when its first price cannot be added', async () => {
    const { connect, importer, publications, catalog, imported, mappings, configuration } =
      await setup();
    await connect('sk_acme', 'stripe-main');
    const report = await importer.execute({
      products: [
        {
          externalProductId: 'prod_pro',
          prices: [{ externalPriceId: 'price_monthly', marketKey: 'nowhere' }],
        },
      ],
    });
    expect(report.items[0]).toMatchObject({
      outcome: 'FAILED',
      catalogProductId: null,
      catalogPriceId: null,
      mapping: null,
    });
    expect(report.products).toEqual([]);
    expect(catalog.discarded).toEqual(['prd_imported_1']);
    expect(publications.rows).toEqual([]);
    expect(imported.rows).toEqual([]);
    expect(await mappings.list(configuration().id)).toEqual([]);
  });

  it('leaves no catalog entry without its mapping when the mapping cannot be recorded', async () => {
    const { connect, importer, publications, catalog, imported, mappings, catalogPrices } =
      await setup();
    await connect('sk_acme', 'stripe-main');
    const put = mappings.put.bind(mappings);
    const failing = (times: number) => {
      let left = times;
      mappings.put = async (mapping) => {
        if (left > 0) {
          left -= 1;
          throw new Error('connection lost');
        }
        return put(mapping);
      };
    };
    // On a product created for it: the product goes with its price.
    failing(1);
    await expect(
      importer.execute({ products: [select('prod_pro', 'price_monthly')] }),
    ).rejects.toThrow('connection lost');
    expect(publications.rows).toEqual([]);
    expect(imported.rows).toEqual([]);
    expect(catalogPrices.prices.size).toBe(0);
    // On a product that was there before: the price alone is withdrawn.
    await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    failing(1);
    await expect(
      importer.execute({ products: [select('prod_pro', 'price_yearly')] }),
    ).rejects.toThrow('connection lost');
    expect(catalog.withdrawn).toHaveLength(1);
    expect(publications.rows).toHaveLength(1);
    expect(publications.rows[0]!.prices.map((held) => held.active)).toEqual([true, false]);
    // Repeated, it completes: the withdrawn price left its cadence free.
    const repeated = await importer.execute({
      products: [select('prod_pro', 'price_monthly', 'price_yearly')],
    });
    expect(outcomes(repeated)).toEqual([
      ['price_monthly', 'UNCHANGED'],
      ['price_yearly', 'IMPORTED'],
    ]);
  });

  it('refuses a price that changed at the provider meanwhile, before the catalog is written', async () => {
    const { world, connect, importer, publications, mappings, configuration } = await setup();
    await connect('sk_acme', 'stripe-main');
    // Described as offered, then read as withdrawn: the comparison every mapping goes through
    // refuses it.
    world.prices.set('price_monthly', { ...comparableOf(price('price_monthly'))!, active: false });
    // Described at one amount, read at another (another price took its place in a test double;
    // the comparison does not trust the description).
    world.prices.set('price_pack', { ...comparableOf(oneTime('price_pack'))!, amount: 2500 });
    const report = await importer.execute({
      products: [select('prod_pro', 'price_monthly'), select('prod_pack', 'price_pack')],
    });
    expect(outcomes(report)).toEqual([
      ['price_monthly', 'FAILED'],
      ['price_pack', 'FAILED'],
    ]);
    expect(report.items[0]!.error).toBeInstanceOf(PriceMismatchError);
    expect((report.items[0]!.error as PriceMismatchError).fields).toEqual(['active']);
    expect((report.items[1]!.error as PriceMismatchError).differences).toEqual([
      { field: 'amount', catalog: 2000, provider: 2500 },
    ]);
    expect(publications.rows).toEqual([]);
    expect(await mappings.list(configuration().id)).toEqual([]);
    // Withdrawn before it was even described: skipped as the list would have shown it.
    world.catalog[0]!.prices[1]!.active = false;
    const skipped = await importer.execute({ products: [select('prod_pro', 'price_yearly')] });
    expect(skipped.items[0]).toMatchObject({ outcome: 'SKIPPED', reason: 'PRICE_INACTIVE' });
    // Gone between the two reads.
    world.catalog.push(product('prod_ghost', 'Ghost', [price('price_ghost')]));
    const read = world.create('stripe', { apiSecret: 'sk_acme', webhookSecret: 'whsec' });
    const original = Object.getPrototypeOf(read).retrievePrice;
    Object.getPrototypeOf(read).retrievePrice = async () => null;
    try {
      const ghost = await importer.execute({ products: [select('prod_ghost', 'price_ghost')] });
      expect(ghost.items[0]!.error).toBeInstanceOf(ProviderPriceNotFoundError);
    } finally {
      Object.getPrototypeOf(read).retrievePrice = original;
    }
    expect(publications.rows).toEqual([]);
  });

  it('derives a stable key from the provider’s name, and numbers it when taken', async () => {
    const { world, connect, importer, catalog } = await setup();
    await connect('sk_acme', 'stripe-main');
    expect(importedProductKeys(world.catalog[0]!).slice(0, 3)).toEqual([
      'pro-plan',
      'pro-plan-2',
      'pro-plan-3',
    ]);
    expect(importedProductKeys(world.catalog[0]!)).toHaveLength(21);
    expect(importedProductKeys(world.catalog[0]!).at(-1)).toBe('prod-pro');
    expect(importedProductKeys(product('prod_X1', '  Édition « Équipe » 2027 ! ', []))[0]).toBe(
      'edition-equipe-2027',
    );
    // A name that gives no key: the provider's id.
    expect(importedProductKeys(product('prod_Ab12', '日本語', []))[0]).toBe('prod-ab12');
    const long = importedProductKeys(product('prod_long', 'x'.repeat(80), []));
    expect(long[0]).toBe('x'.repeat(50));
    expect(long[1]).toBe(`${'x'.repeat(48)}-2`);
    expect(long.every((key) => key.length <= 50)).toBe(true);

    // The catalog already has a product under that key, and another provider product bears
    // the same name.
    catalog.keys.set('prd_existing', 'pro-plan');
    world.catalog.push(
      product('prod_pro_bis', 'Pro plan', [price('price_bis', { interval: 'year' })]),
    );
    const report = await importer.execute({
      products: [select('prod_pro', 'price_monthly'), select('prod_pro_bis', 'price_bis')],
    });
    expect(report.products.map((imported) => imported.productKey)).toEqual([
      'pro-plan-2',
      'pro-plan-3',
    ]);
  });

  it('takes the key and the kind the admin names, and refuses what the catalog refuses', async () => {
    const { connect, importer, catalog, publications } = await setup();
    await connect('sk_acme', 'stripe-main');
    catalog.keys.set('prd_existing', 'taken');
    const attempt = (options: { productKey?: string; kind?: string }) =>
      importer.execute({
        products: [
          {
            externalProductId: 'prod_pack',
            ...options,
            prices: [{ externalPriceId: 'price_pack' }],
          },
        ],
      });
    // A key the admin chose is never numbered behind their back.
    const taken = await attempt({ productKey: 'taken' });
    expect(taken.items[0]!.error).toMatchObject({ reason: 'PRODUCT_KEY_TAKEN' });
    const invalid = await attempt({ productKey: 'no spaces' });
    expect(invalid.items[0]!.error).toMatchObject({ reason: 'PRODUCT_INVALID' });
    const unknownKind = await attempt({ kind: 'bundle' });
    expect(unknownKind.items[0]!.error).toMatchObject({ reason: 'PRODUCT_INVALID' });
    expect(publications.rows).toEqual([]);
    const named = await attempt({ productKey: 'CREDITS', kind: 'add_on' });
    expect(named.products[0]).toMatchObject({ productKey: 'CREDITS', created: true });
    expect(catalog.kinds.get(named.products[0]!.catalogProductId)).toBe('add_on');
    // Every key derived from the name is taken, and so is the one from the id.
    for (const key of importedProductKeys(product('prod_pro', 'Pro plan', []))) {
      catalog.keys.set(`prd_${key}`, key);
    }
    const exhausted = await importer.execute({
      products: [{ externalProductId: 'prod_pro', prices: [{ externalPriceId: 'price_monthly' }] }],
    });
    expect(exhausted.items[0]!.error).toMatchObject({ reason: 'PRODUCT_KEY_TAKEN' });
  });

  it('imports again into a new product once the admin deleted the first one', async () => {
    const { connect, importer, catalog, imported, mappings, configuration } = await setup();
    await connect('sk_acme', 'stripe-main');
    await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    await catalog.discardProduct('prd_imported_1');
    await mappings.delete('prc_imported_2', configuration().id);
    const report = await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    expect(report.items[0]).toMatchObject({ outcome: 'IMPORTED' });
    expect(report.products[0]).toMatchObject({ created: true, productKey: 'pro-plan' });
    expect(imported.rows).toEqual([
      expect.objectContaining({ catalogProductId: report.products[0]!.catalogProductId }),
    ]);
  });

  it('uses the catalog product a concurrent import of the same provider product recorded first', async () => {
    const { connect, importer, catalog, imported, publications, configuration } = await setup();
    await connect('sk_acme', 'stripe-main');
    // The other request created its product and recorded it between this one's read and claim.
    const claim = imported.claim.bind(imported);
    imported.claim = async (row) => {
      const theirs = await catalog.createProduct({ key: 'theirs', name: 'Pro plan', kind: 'plan' });
      if (!theirs.created) {
        throw new Error('unexpected');
      }
      await claim({ ...row, catalogProductId: theirs.productId });
      imported.claim = claim;
      return claim(row);
    };
    const report = await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    expect(report.items[0]).toMatchObject({ outcome: 'IMPORTED' });
    expect(report.products[0]).toMatchObject({ productKey: 'theirs', created: false });
    // Its own product was taken back: one catalog product for the provider product.
    expect(catalog.discarded).toEqual(['prd_imported_1']);
    expect(publications.rows.map((row) => row.productId)).toEqual([
      report.products[0]!.catalogProductId,
    ]);
    expect(await imported.list(configuration().id)).toHaveLength(1);
  });

  it('caps a selection, and stops on a key lacking rights or a provider out of reach', async () => {
    const { world, connect, importer, publications } = await setup();
    await expect(
      importer.execute({ products: [select('prod_pro', 'price_monthly')] }),
    ).rejects.toBeInstanceOf(BillingNotConfiguredError);
    await connect('sk_acme', 'stripe-main');
    const many = Array.from({ length: IMPORT_SELECTION_MAX + 1 }, (_, index) => `price_${index}`);
    await expect(
      importer.execute({ products: [select('prod_pro', ...many)] }),
    ).rejects.toBeInstanceOf(BillingInvalidError);
    await expect(importer.execute({ products: [] })).rejects.toBeInstanceOf(BillingInvalidError);
    await expect(importer.execute({ products: [select('prod_pro')] })).rejects.toBeInstanceOf(
      BillingInvalidError,
    );
    expect(world.catalogPriceReads).toEqual([]);

    world.missingPermissions.set('sk_acme', ['products']);
    await expect(
      importer.execute({ products: [select('prod_pro', 'price_monthly', 'price_yearly')] }),
    ).rejects.toMatchObject({ permissions: ['products'] });
    world.missingPermissions.clear();
    world.unavailable = true;
    await expect(
      importer.execute({ products: [select('prod_pro', 'price_monthly')] }),
    ).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(publications.rows).toEqual([]);
    // One call after the other, never two at once.
    world.unavailable = false;
    await importer.execute({
      products: [
        select('prod_pro', 'price_monthly', 'price_yearly'),
        select('prod_pack', 'price_pack'),
      ],
    });
    expect(world.catalogPriceReads.slice(-3)).toEqual([
      'price_monthly',
      'price_yearly',
      'price_pack',
    ]);
  });

  it('imports into the active configuration only: another account starts from nothing', async () => {
    const { connect, importer, mappings, imported, configurations } = await setup();
    await connect('sk_acme', 'stripe-main');
    await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    const first = configurations.rows.find((row) => row.active)!.id;
    await connect('sk_other', 'stripe-other');
    const second = configurations.rows.find((row) => row.active)!.id;
    const report = await importer.execute({ products: [select('prod_pro', 'price_monthly')] });
    // The other account's price is another object: imported for it, into its own product.
    expect(report.items[0]).toMatchObject({ outcome: 'IMPORTED' });
    expect(report.products[0]).toMatchObject({ created: true, productKey: 'pro-plan-2' });
    expect(state(report.items[0]!.mapping)?.providerConfigurationId).toBe(second);
    expect(await mappings.list(first)).toHaveLength(1);
    expect(await mappings.list(second)).toHaveLength(1);
    expect(imported.rows.map((row) => row.providerConfigurationId)).toEqual([first, second]);
  });
});

describe('ownership of what was imported (#437)', () => {
  it('never updates, withdraws nor replaces an imported product or price at the provider', async () => {
    const { world, connect, importer, publications, requestSync, sync, queue, publish, products } =
      await setup();
    await connect('sk_acme', 'stripe-main');
    const report = await importer.execute({
      products: [select('prod_pro', 'price_monthly', 'price_yearly')],
    });
    const productId = report.products[0]!.catalogProductId;
    // The catalog changes the product and withdraws a price: nothing is asked of the worker,
    // and the job itself, were it run, would do nothing.
    const held = publications.rows[0]!;
    held.name = 'Pro 2027';
    held.active = true;
    held.prices[0]!.active = false;
    await requestSync.execute({ catalogProductId: productId });
    expect(queue.jobs).toEqual([]);
    await sync.execute({ catalogProductId: productId });
    expect(world.productUpdates).toEqual([]);
    expect(world.priceActivations).toEqual([]);
    expect(await products.listForProduct(productId)).toEqual([]);
    // « Publish all » leaves an imported price as the admin's.
    held.prices[0]!.active = true;
    const all = await publish.all({});
    expect(all.items.map((item) => [item.outcome, item.reason])).toEqual([
      ['SKIPPED', 'LINKED_MANUALLY'],
      ['SKIPPED', 'LINKED_MANUALLY'],
    ]);
    expect(world.publications).toEqual([]);

    // The admin then adds a catalog price and publishes it: Pilo creates its own product for
    // that one, and the follow-ups touch it and the price it created, never the imported ones.
    held.prices.push({
      priceId: 'prc_quarterly',
      type: 'recurring',
      amount: 7900,
      currency: 'EUR',
      interval: 'month',
      intervalCount: 3,
      active: true,
    });
    await publish.price({ catalogPriceId: 'prc_quarterly' });
    held.name = 'Pro 2028';
    held.prices[0]!.active = false;
    held.prices[2]!.active = false;
    await requestSync.execute({ catalogProductId: productId });
    expect(queue.jobs).toHaveLength(1);
    await sync.execute({ catalogProductId: productId });
    expect(world.productUpdates.map((update) => update.externalProductId)).toEqual([
      `prod_${productId}`,
    ]);
    expect(world.priceActivations).toEqual([
      { externalPriceId: 'price_pilo_1', catalogPriceId: 'prc_quarterly', active: false },
    ]);
  });

  it('gives an imported price a counterpart of Pilo’s on republication, and leaves the admin’s', async () => {
    const { world, connect, importer, tax, mappings, configuration, publications } = await setup();
    await connect('sk_acme', 'stripe-main');
    const report = await importer.execute({ products: [select('prod_pack', 'price_pack')] });
    publications.rows[0]!.active = true;
    const catalogPriceId = report.items[0]!.catalogPriceId!;
    await tax.set({
      taxHandling: 'provider_tax',
      priceTaxBehavior: 'exclusive',
      republish: true,
    });
    expect(state(await mappings.find(catalogPriceId, configuration().id))).toMatchObject({
      origin: 'CREATED',
      externalPriceId: 'price_pilo_1',
      taxBehavior: 'exclusive',
    });
    // The admin's price was not withdrawn.
    expect(world.priceActivations).toEqual([]);
  });
});

describe('importing under a tax handling (#437)', () => {
  it('follows the rule of every mapping: the price must carry the configuration’s tax behaviour', async () => {
    const { world, connect, importer, tax, publications } = await setup();
    await connect('sk_acme', 'stripe-main');
    world.catalog[0]!.prices[1]!.taxBehavior = 'exclusive';
    world.catalog[1]!.prices[0]!.taxBehavior = 'inclusive';
    const selection = {
      products: [
        select('prod_pro', 'price_monthly', 'price_yearly'),
        select('prod_pack', 'price_pack'),
      ],
    };
    const attempt = async () => {
      const report = await importer.execute(selection);
      return report.items.map((item) => [
        item.outcome,
        item.error instanceof PriceTaxBehaviorMismatchError
          ? [item.error.expected, item.error.actual]
          : null,
      ]);
    };
    await tax.set({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' });
    expect(await attempt()).toEqual([
      ['FAILED', ['exclusive', 'unspecified']],
      ['IMPORTED', null],
      ['FAILED', ['exclusive', 'inclusive']],
    ]);
    // Only the price that fits made it into the catalog.
    expect(publications.rows.map((row) => row.prices.length)).toEqual([1]);
    // The setting cannot move while the imported price contradicts it, like any mapping.
    await expect(
      tax.set({ taxHandling: 'merchant_of_record', priceTaxBehavior: 'inclusive' }),
    ).rejects.toMatchObject({ name: 'TaxBehaviorConflictError' });
    await tax.set({ taxHandling: 'none' });
    // Without a handling, what a price says of tax is not looked at; the mapping records it.
    const free = await importer.execute(selection);
    expect(outcomes(free)).toEqual([
      ['price_monthly', 'IMPORTED'],
      ['price_yearly', 'UNCHANGED'],
      ['price_pack', 'IMPORTED'],
    ]);
    expect(state(free.items[2]!.mapping)?.taxBehavior).toBe('inclusive');
    expect((await tax.get()).conflictingPriceIds).toEqual([]);
  });

  it('records the provider product’s tax code as the catalog product’s own, when valid and free', async () => {
    const { world, connect, importer, taxCodes } = await setup();
    await connect('sk_acme', 'stripe-main');
    world.catalog[1]!.taxCode = 'not-a-code';
    world.catalog.push(
      product('prod_goods', 'Goods', [price('price_goods')], { taxCode: 'txcd_99999999' }),
    );
    const report = await importer.execute({
      products: [
        select('prod_pro', 'price_monthly'),
        select('prod_pack', 'price_pack'),
        select('prod_goods', 'price_goods'),
      ],
    });
    expect(
      report.products.map((imported) => [
        imported.taxCode,
        imported.taxCodeRecorded,
        imported.merchantOfRecordEligible,
      ]),
    ).toEqual([
      [SAAS, true, true],
      // Not a code the provider can take back: nothing is recorded.
      ['not-a-code', false, false],
      // Valid, though not one the provider sells as merchant of record: recorded, and said.
      ['txcd_99999999', true, false],
    ]);
    expect(taxCodes.rows.map((row) => [row.catalogProductId, row.taxCode, row.provider])).toEqual([
      [report.products[0]!.catalogProductId, SAAS, 'stripe'],
      [report.products[2]!.catalogProductId, 'txcd_99999999', 'stripe'],
    ]);
    // The admin's own choice is never overwritten by a later import.
    taxCodes.rows[0]!.taxCode = 'txcd_10000000';
    const later = await importer.execute({ products: [select('prod_pro', 'price_yearly')] });
    expect(later.products[0]).toMatchObject({ taxCode: SAAS, taxCodeRecorded: false });
    expect(taxCodes.rows[0]!.taxCode).toBe('txcd_10000000');
  });

  it('as merchant of record, reports an ineligible tax code without refusing nor writing it', async () => {
    const { world, connect, importer, tax } = await setup();
    await connect('sk_acme', 'stripe-main');
    await tax.set({ taxHandling: 'merchant_of_record', priceTaxBehavior: 'inclusive' });
    world.catalog[1]!.prices[0]!.taxBehavior = 'inclusive';
    const report = await importer.execute({ products: [select('prod_pack', 'price_pack')] });
    expect(report.items[0]).toMatchObject({ outcome: 'IMPORTED' });
    expect(report.products[0]).toMatchObject({
      taxCode: null,
      taxCodeRecorded: false,
      merchantOfRecordEligible: false,
    });
    expect(world.productUpdates).toEqual([]);
  });
});
