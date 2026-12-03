import { describe, expect, it } from 'vitest';
import {
  BillingInvalidError,
  DiscountArchivedError,
  DiscountNotFoundError,
  DiscountProductNotFoundError,
  PromotionCodeArchivedError,
  PromotionCodeNotFoundError,
  PromotionCodeTakenError,
} from '../domain/errors.js';
import { Discounts } from './discounts.js';
import { InMemoryCatalogProducts, InMemoryDiscounts } from './testing.js';

const DAY = 86_400_000;

function setup() {
  let now = new Date('2026-12-01T10:00:00Z');
  const repository = new InMemoryDiscounts();
  const products = new InMemoryCatalogProducts();
  products.ids.add('prd_pro').add('prd_team');
  const discounts = new Discounts(repository, products, () => now);
  return {
    discounts,
    repository,
    later: (days: number) => {
      now = new Date(now.getTime() + days * DAY);
    },
    now: () => now,
  };
}

const launch = {
  name: 'Launch offer',
  percentOff: 20,
  duration: 'REPEATING' as const,
  durationMonths: 3,
};

describe('Discounts', () => {
  it('creates a percentage or a fixed amount, never both', async () => {
    const { discounts } = setup();
    const percent = await discounts.create({ ...launch, productIds: ['prd_pro', 'prd_pro'] });
    expect(percent.discount.toState()).toMatchObject({
      name: 'Launch offer',
      percentOff: 20,
      amountOff: null,
      currency: null,
      duration: 'REPEATING',
      durationMonths: 3,
      productIds: ['prd_pro'],
      maxRedemptions: null,
      expiresAt: null,
      archivedAt: null,
    });
    expect(percent.discount.id).toMatch(/^dsc_/);
    const amount = await discounts.create({
      name: 'Partner',
      amountOff: 500,
      currency: 'EUR',
      duration: 'ONCE',
    });
    expect(amount.discount.toState()).toMatchObject({ amountOff: 500, currency: 'EUR' });

    const refused = [
      { ...launch, amountOff: 500, currency: 'EUR' },
      { name: 'x', duration: 'ONCE' as const },
      { ...launch, percentOff: 0 },
      { ...launch, percentOff: 101 },
      { ...launch, percentOff: 12.5 },
      { name: 'x', amountOff: 500, duration: 'ONCE' as const },
      { name: 'x', amountOff: 500, currency: 'eur', duration: 'ONCE' as const },
      { ...launch, durationMonths: undefined },
      { ...launch, duration: 'FOREVER' as const },
      { ...launch, durationMonths: 121 },
      { ...launch, name: '  ' },
      { ...launch, maxRedemptions: 0 },
      { ...launch, expiresAt: new Date('2026-11-30T00:00:00Z') },
    ];
    for (const input of refused) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(discounts.create(input)).rejects.toThrow(BillingInvalidError);
    }
  });

  it('refuses unknown catalog products and names them', async () => {
    const { discounts } = setup();
    await expect(
      discounts.create({ ...launch, productIds: ['prd_pro', 'prd_gone'] }),
    ).rejects.toEqual(new DiscountProductNotFoundError(['prd_gone']));
    const created = await discounts.create(launch);
    const error = await discounts
      .update(created.discount.id, { productIds: ['prd_nope'] })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DiscountProductNotFoundError);
    expect((error as DiscountProductNotFoundError).productIds).toEqual(['prd_nope']);
  });

  it('edits the name, products, limit and expiry, never the value', async () => {
    const { discounts, later } = setup();
    const created = await discounts.create({ ...launch, maxRedemptions: 10 });
    later(1);
    const updated = await discounts.update(created.discount.id, {
      name: 'Spring',
      productIds: ['prd_team'],
      maxRedemptions: null,
      expiresAt: new Date('2027-01-01T00:00:00Z'),
    });
    expect(updated.discount.toState()).toMatchObject({
      name: 'Spring',
      percentOff: 20,
      productIds: ['prd_team'],
      maxRedemptions: null,
      expiresAt: new Date('2027-01-01T00:00:00Z'),
      updatedAt: new Date('2026-12-02T10:00:00Z'),
    });
    const kept = await discounts.update(created.discount.id, {});
    expect(kept.discount.toState().expiresAt).toEqual(new Date('2027-01-01T00:00:00Z'));
    await expect(discounts.update('dsc_missing', {})).rejects.toThrow(DiscountNotFoundError);
  });

  it('archives a discount: no more edits or codes, archiving again changes nothing', async () => {
    const { discounts, later } = setup();
    const created = await discounts.create(launch);
    const archived = await discounts.archive(created.discount.id);
    expect(archived.discount.status).toBe('ARCHIVED');
    const archivedAt = archived.discount.toState().archivedAt;
    later(1);
    expect((await discounts.archive(created.discount.id)).discount.toState().archivedAt).toEqual(
      archivedAt,
    );
    await expect(discounts.update(created.discount.id, { name: 'x' })).rejects.toThrow(
      DiscountArchivedError,
    );
    await expect(
      discounts.createCode({ discountId: created.discount.id, code: 'LATE' }),
    ).rejects.toThrow(DiscountArchivedError);
  });

  it('adds promotion codes unique without case, with their own limit and expiry', async () => {
    const { discounts, later } = setup();
    const first = await discounts.create(launch);
    later(1);
    const second = await discounts.create({ ...launch, name: 'Other' });
    const { code, redemptions } = await discounts.createCode({
      discountId: first.discount.id,
      code: 'Spring25',
      maxRedemptions: 50,
    });
    expect(redemptions).toEqual({ redeemed: 0, reserved: 0 });
    expect(code.toState()).toMatchObject({
      discountId: first.discount.id,
      code: 'Spring25',
      codeKey: 'SPRING25',
      maxRedemptions: 50,
      archivedAt: null,
    });
    expect(code.id).toMatch(/^pco_/);
    await expect(
      discounts.createCode({ discountId: second.discount.id, code: 'spring25' }),
    ).rejects.toThrow(PromotionCodeTakenError);
    for (const text of ['AB', 'has space', 'x'.repeat(41), 'émoji']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        discounts.createCode({ discountId: first.discount.id, code: text }),
      ).rejects.toThrow(BillingInvalidError);
    }
    await expect(discounts.createCode({ discountId: 'dsc_missing', code: 'NOPE' })).rejects.toThrow(
      DiscountNotFoundError,
    );

    const listed = await discounts.list();
    expect(listed.map((view) => [view.discount.id, view.codes.map((item) => item.id)])).toEqual([
      [second.discount.id, []],
      [first.discount.id, [code.id]],
    ]);
  });

  it('edits and archives a promotion code', async () => {
    const { discounts } = setup();
    const created = await discounts.create(launch);
    const { code } = await discounts.createCode({
      discountId: created.discount.id,
      code: 'PARTNER',
    });
    const { code: updated } = await discounts.updateCode(code.id, {
      maxRedemptions: 5,
      expiresAt: new Date('2027-01-01T00:00:00Z'),
    });
    expect(updated.toState()).toMatchObject({
      maxRedemptions: 5,
      expiresAt: new Date('2027-01-01T00:00:00Z'),
    });
    const { code: archived } = await discounts.archiveCode(code.id);
    expect(archived.isArchived).toBe(true);
    await expect(discounts.updateCode(code.id, { maxRedemptions: 1 })).rejects.toThrow(
      PromotionCodeArchivedError,
    );
    await expect(discounts.archiveCode('pco_missing')).rejects.toThrow(PromotionCodeNotFoundError);
    // An archived code keeps its text taken.
    await expect(
      discounts.createCode({ discountId: created.discount.id, code: 'partner' }),
    ).rejects.toThrow(PromotionCodeTakenError);
  });
});
