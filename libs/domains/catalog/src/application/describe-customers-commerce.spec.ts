import { describe, expect, it } from 'vitest';
import { DescribeCustomersCommerce } from './describe-customers-commerce.js';
import type {
  CustomerCommerceReader,
  PaidSubscriptionLine,
  PaymentHealth,
  PrimaryOfferLine,
} from './catalog.types.js';

const now = new Date('2026-10-05T10:00:00.000Z');

class FakeReader implements CustomerCommerceReader {
  paid: PaidSubscriptionLine[] = [];
  offers: PrimaryOfferLine[] = [];

  async paidSubscriptions(_now: Date, organizationIds?: string[]) {
    return this.paid.filter(
      (line) => organizationIds === undefined || organizationIds.includes(line.organizationId),
    );
  }

  async primaryOffers(organizationIds: string[]) {
    return this.offers.filter((line) => organizationIds.includes(line.organizationId));
  }
}

function setup(pastDue: string[] = []) {
  const reader = new FakeReader();
  const payments: PaymentHealth = {
    pastDue: async () => pastDue.map((subscriptionId) => ({ subscriptionId, graceEndsAt: null })),
  };
  return { reader, describe: new DescribeCustomersCommerce(reader, payments, () => now) };
}

const offer = (
  organizationId: string,
  key: string,
  origin: PrimaryOfferLine['origin'],
  since: string,
): PrimaryOfferLine => ({ organizationId, key, name: key, origin, since: new Date(since) });

describe('DescribeCustomersCommerce', () => {
  it('says subscribed, at risk (past due or ending) or free, with the primary offer', async () => {
    const { reader, describe: commerce } = setup(['sub_late']);
    reader.paid = [
      { id: 'sub_a', organizationId: 'org_a', endsAt: null },
      { id: 'sub_late', organizationId: 'org_b', endsAt: null },
      { id: 'sub_c', organizationId: 'org_c', endsAt: new Date('2026-11-01T00:00:00.000Z') },
      // At risk wins over a healthy subscription of the same organization.
      { id: 'sub_c2', organizationId: 'org_c', endsAt: null },
    ];
    reader.offers = [
      offer('org_a', 'CREDITS', 'purchase', '2026-10-01'),
      offer('org_a', 'PRO', 'subscription', '2026-01-01'),
      offer('org_d', 'OLD', 'purchase', '2026-01-01'),
      offer('org_d', 'NEW', 'purchase', '2026-09-01'),
    ];

    await expect(commerce.describe(['org_a', 'org_b', 'org_c', 'org_d', 'org_a'])).resolves.toEqual(
      [
        {
          organizationId: 'org_a',
          status: 'SUBSCRIBED',
          primaryOffer: { key: 'PRO', name: 'PRO' },
        },
        { organizationId: 'org_b', status: 'AT_RISK', primaryOffer: null },
        { organizationId: 'org_c', status: 'AT_RISK', primaryOffer: null },
        { organizationId: 'org_d', status: 'FREE', primaryOffer: { key: 'NEW', name: 'NEW' } },
      ],
    );
    await expect(commerce.describe([])).resolves.toEqual([]);
  });

  it('scopes the organizations of a status; free ones are every other organization', async () => {
    const { reader, describe: commerce } = setup(['sub_late']);
    reader.paid = [
      { id: 'sub_a', organizationId: 'org_a', endsAt: null },
      { id: 'sub_late', organizationId: 'org_b', endsAt: null },
    ];
    await expect(commerce.scope('SUBSCRIBED')).resolves.toEqual({
      organizationIds: ['org_a'],
      exclude: false,
    });
    await expect(commerce.scope('AT_RISK')).resolves.toEqual({
      organizationIds: ['org_b'],
      exclude: false,
    });
    await expect(commerce.scope('FREE')).resolves.toEqual({
      organizationIds: ['org_a', 'org_b'],
      exclude: true,
    });
  });
});
