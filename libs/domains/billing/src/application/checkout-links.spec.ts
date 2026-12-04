import { describe, expect, it } from 'vitest';
import { BillingSettings } from '../domain/billing-settings.js';
import {
  BillingInvalidError,
  CatalogPriceNotFoundError,
  CheckoutLinkArchivedError,
  CheckoutLinkNotFoundError,
  PromotionCodeInvalidError,
  PromotionCodeNotFoundError,
} from '../domain/errors.js';
import { CheckoutLinks } from './checkout-links.js';
import { Discounts } from './discounts.js';
import { ResolveCheckoutLink } from './resolve-checkout-link.js';
import {
  InMemoryBillingSettings,
  InMemoryCatalogOffers,
  InMemoryCatalogProducts,
  InMemoryCheckoutLinks,
  InMemoryDiscounts,
} from './testing.js';

const DAY = 86_400_000;

async function setup() {
  let now = new Date('2026-12-01T10:00:00Z');
  const clock = () => now;
  const links = new InMemoryCheckoutLinks();
  const discounts = new InMemoryDiscounts();
  const offers = new InMemoryCatalogOffers();
  const settings = new InMemoryBillingSettings();
  const products = new InMemoryCatalogProducts();
  products.ids.add('prd_pro');
  offers.offers.set('prc_pro', {
    priceId: 'prc_pro',
    productId: 'prd_pro',
    productKey: 'PRO',
    marketKey: 'eu',
    type: 'recurring',
    amount: 2900,
    currency: 'EUR',
    interval: 'month',
    intervalCount: 1,
    trialDays: null,
    available: true,
  });
  offers.offers.set('prc_pack', {
    priceId: 'prc_pack',
    productId: 'prd_pack',
    productKey: 'PACK',
    marketKey: null,
    type: 'one_time',
    amount: 1000,
    currency: 'USD',
    interval: null,
    intervalCount: 1,
    trialDays: null,
    available: true,
  });
  const admin = new Discounts(discounts, products, clock);
  const half = await admin.create({
    name: 'Half',
    percentOff: 50,
    duration: 'REPEATING',
    durationMonths: 3,
    productIds: ['prd_pro'],
    maxRedemptions: 1,
  });
  const { code } = await admin.createCode({ discountId: half.discount.id, code: 'LAUNCH' });
  return {
    links: new CheckoutLinks({ links, discounts, offers, settings, clock }),
    resolve: new ResolveCheckoutLink({ links, discounts, offers, clock }),
    repository: links,
    discounts,
    offers,
    settings,
    admin,
    discountId: half.discount.id,
    codeId: code.id,
    later: (days: number) => {
      now = new Date(now.getTime() + days * DAY);
    },
    now: clock,
  };
}

describe('CheckoutLinks', () => {
  it('creates a link with a random token, and its url once the template is set', async () => {
    const { links, settings, codeId, now, later } = await setup();
    const view = await links.create({
      name: ' Newsletter ',
      priceId: 'prc_pro',
      promotionCodeId: codeId,
      successUrlTemplate: 'https://app.example.com/thanks/{checkoutId}',
    });
    const state = view.link.toState();
    expect(view.link.id).toMatch(/^cln_/);
    expect(state).toMatchObject({
      name: 'Newsletter',
      catalogPriceId: 'prc_pro',
      quantity: 1,
      promotionCodeId: codeId,
      successUrlTemplate: 'https://app.example.com/thanks/{checkoutId}',
      cancelUrlTemplate: null,
    });
    expect(state.token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(view).toMatchObject({ promotionCode: 'LAUNCH', url: null });
    later(1);
    const other = await links.create({ name: 'Other', priceId: 'prc_pro' });
    expect(other.link.toState().token).not.toBe(state.token);

    const configured = BillingSettings.initial();
    configured.change({ checkoutLinkUrlTemplate: 'https://app.example.com/buy/{token}' }, now());
    await settings.save(configured);
    expect((await links.get(view.link.id)).url).toBe(`https://app.example.com/buy/${state.token}`);
    expect((await links.list()).map((item) => item.link.id)).toEqual([other.link.id, view.link.id]);
  });

  it('refuses an unknown price, an unknown code, or a code that does not suit the price', async () => {
    const { links, codeId } = await setup();
    await expect(links.create({ name: 'X', priceId: 'prc_gone' })).rejects.toThrow(
      CatalogPriceNotFoundError,
    );
    await expect(
      links.create({ name: 'X', priceId: 'prc_pro', promotionCodeId: 'pco_gone' }),
    ).rejects.toThrow(PromotionCodeNotFoundError);
    await expect(
      links.create({ name: 'X', priceId: 'prc_pack', promotionCodeId: codeId }),
    ).rejects.toMatchObject(new PromotionCodeInvalidError('PRODUCT_NOT_ELIGIBLE'));
    await expect(
      links.create({ name: 'X', priceId: 'prc_pro', successUrlTemplate: 'javascript:alert(1)' }),
    ).rejects.toThrow(BillingInvalidError);
    await expect(links.create({ name: 'X', priceId: 'prc_pro', quantity: 0 })).rejects.toThrow(
      BillingInvalidError,
    );
    await expect(links.get('cln_gone')).rejects.toThrow(CheckoutLinkNotFoundError);
  });

  it('changes everything but the price, and refuses changes once archived', async () => {
    const { links, codeId } = await setup();
    const { link } = await links.create({ name: 'X', priceId: 'prc_pro' });
    const changed = await links.update(link.id, {
      name: 'Y',
      quantity: 3,
      promotionCodeId: codeId,
      expiresAt: new Date('2027-01-01T00:00:00Z'),
    });
    expect(changed.link.toState()).toMatchObject({
      name: 'Y',
      quantity: 3,
      promotionCodeId: codeId,
    });
    expect(changed.promotionCode).toBe('LAUNCH');
    const removed = await links.update(link.id, { promotionCodeId: null, expiresAt: null });
    expect(removed.link.toState()).toMatchObject({ promotionCodeId: null, expiresAt: null });

    const archived = await links.archive(link.id);
    expect(archived.link.isArchived).toBe(true);
    await links.archive(link.id);
    await expect(links.update(link.id, { name: 'Z' })).rejects.toThrow(CheckoutLinkArchivedError);
  });
});

describe('ResolveCheckoutLink', () => {
  it('describes the offer and the discount, and whether a checkout may start', async () => {
    const { links, resolve, codeId } = await setup();
    const { link } = await links.create({
      name: 'X',
      priceId: 'prc_pro',
      quantity: 2,
      promotionCodeId: codeId,
    });
    const token = link.toState().token;
    const resolved = await resolve.execute(token);
    expect(resolved).toMatchObject({
      offer: { productKey: 'PRO', marketKey: 'eu', amount: 2900 },
      promotionCode: 'LAUNCH',
      discount: { percentOff: 50, duration: 'REPEATING', durationMonths: 3 },
      subtotal: 5800,
      discountAmount: 2900,
      total: 2900,
      refusal: null,
      promotionCodeRefusal: null,
    });
    await expect(resolve.execute('unknown')).rejects.toThrow(CheckoutLinkNotFoundError);
  });

  it('says why a link may not be used', async () => {
    const { links, resolve, offers, discounts, discountId, codeId, later } = await setup();
    const coded = await links.create({ name: 'X', priceId: 'prc_pro', promotionCodeId: codeId });
    const token = coded.link.toState().token;

    // A pending checkout holds the code's only place.
    discounts.redemptionRows.set('rdm_1', {
      id: 'rdm_1',
      discountId,
      promotionCodeId: codeId,
      checkoutId: 'chk_1',
      organizationId: 'org_1',
      status: 'RESERVED',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(await resolve.execute(token)).toMatchObject({
      refusal: 'PROMOTION_CODE_INVALID',
      promotionCodeRefusal: 'LIMIT_REACHED',
      discountAmount: 0,
      total: 2900,
    });

    offers.offers.set('prc_pro', { ...offers.offers.get('prc_pro')!, available: false });
    expect((await resolve.execute(token)).refusal).toBe('NOT_SELLABLE');

    const expiring = await links.create({
      name: 'Y',
      priceId: 'prc_pack',
      expiresAt: new Date('2026-12-02T10:00:00Z'),
    });
    later(2);
    expect((await resolve.execute(expiring.link.toState().token)).refusal).toBe('EXPIRED');
    await links.archive(expiring.link.id);
    expect((await resolve.execute(expiring.link.toState().token)).refusal).toBe('ARCHIVED');
  });
});

describe('BillingSettings.checkoutLinkUrlTemplate', () => {
  it('must be an http(s) URL with {token}', () => {
    const settings = BillingSettings.initial();
    const now = new Date();
    expect(() =>
      settings.change({ checkoutLinkUrlTemplate: 'https://app.example.com/buy' }, now),
    ).toThrow(BillingInvalidError);
    settings.change({ checkoutLinkUrlTemplate: 'https://app.example.com/buy/{token}' }, now);
    expect(settings.toState().checkoutLinkUrlTemplate).toBe('https://app.example.com/buy/{token}');
  });
});
