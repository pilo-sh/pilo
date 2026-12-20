import { describe, expect, it } from 'vitest';
import { SalesExportTooLargeError } from '../domain/errors.js';
import { SALES_EXPORT_MAX_ROWS } from './billing.constants.js';
import type { CheckoutState, CheckoutStatus } from '../domain/billing.types.js';
import { ListSalesCheckouts } from './list-sales-checkouts.js';
import { FakeCustomerDirectory, InMemorySales } from './testing.js';

const now = new Date('2026-12-01T10:00:00.000Z');

function checkout(id: string, organizationId: string, status: CheckoutStatus): CheckoutState {
  return {
    id,
    organizationId,
    providerConfigurationId: 'bpc_1',
    accountId: 'acc_1',
    mode: 'payment',
    catalogPriceId: 'price_1',
    productRevisionId: 'rev_1',
    productName: 'Credits',
    discountId: null,
    promotionCodeId: null,
    promotionCode: null,
    discountAmount: 0,
    trialDays: null,
    taxHandling: 'none',
    priceTaxBehavior: null,
    taxAmount: 0,
    interval: null,
    intervalCount: null,
    externalPriceId: 'price_ext',
    amount: 900,
    currency: 'EUR',
    quantity: 1,
    status,
    externalSessionId: status === 'FAILED' ? null : `cs_${id}`,
    url: status === 'FAILED' ? null : `https://pay.example.com/${id}`,
    externalPaymentId: status === 'PAID' ? `pi_${id}` : null,
    createdAt: now,
    updatedAt: now,
  };
}

// Four checkouts of two organizations, chk_4 the newest.
function setup() {
  const sales = new InMemorySales();
  for (const state of [
    checkout('chk_1', 'org_acme', 'PAID'),
    checkout('chk_2', 'org_solo', 'EXPIRED'),
    checkout('chk_3', 'org_acme', 'FAILED'),
    checkout('chk_4', 'org_acme', 'PENDING'),
  ]) {
    // One a day: chk_1 on December 1, chk_4 on December 4.
    const day = Number(state.id.slice(4)) - 1;
    const createdAt = new Date(now.getTime() + day * 86_400_000);
    sales.checkouts.set(state.id, { ...state, createdAt, updatedAt: createdAt });
  }
  const customers = new FakeCustomerDirectory([
    {
      id: 'org_acme',
      name: 'Acme',
      ownerEmail: 'ada@acme.test',
      logoUrl: '/v1/organization-logos/olg_acme',
    },
    { id: 'org_solo', name: null, ownerEmail: 'bob@example.com', logoUrl: null },
  ]);
  return new ListSalesCheckouts(sales, customers);
}

describe('ListSalesCheckouts', () => {
  it('lists every organization’s checkouts, newest first, with counts and names', async () => {
    const page = await setup().execute({});
    expect(page.items.map((item) => item.checkout.toState().id)).toEqual([
      'chk_4',
      'chk_3',
      'chk_2',
      'chk_1',
    ]);
    expect(page.items[0]?.organization.logoUrl).toBe('/v1/organization-logos/olg_acme');
    expect(page.items[2]?.organization).toEqual({
      id: 'org_solo',
      name: null,
      ownerEmail: 'bob@example.com',
      logoUrl: null,
    });
    expect(page.counts).toEqual({ pending: 1, paid: 1, failed: 1, expired: 1 });
    expect(page.next).toBeNull();
  });

  it('pages with a cursor', async () => {
    const list = setup();
    const first = await list.execute({ limit: 3 });
    expect(first.items).toHaveLength(3);
    expect(first.next).toBe('chk_2');
    const second = await list.execute({ limit: 3, before: first.next ?? undefined });
    expect(second.items.map((item) => item.checkout.toState().id)).toEqual(['chk_1']);
    expect(second.next).toBeNull();
  });

  it('filters by status, keeping the counts of the whole search', async () => {
    const page = await setup().execute({ status: 'PAID', query: 'acme' });
    expect(page.items.map((item) => item.checkout.toState().id)).toEqual(['chk_1']);
    expect(page.counts).toEqual({ pending: 1, paid: 1, failed: 1, expired: 0 });
  });

  it('keeps the checkouts created in [from, to), counts included (#217)', async () => {
    const page = await setup().execute({
      from: new Date('2026-12-02T00:00:00.000Z'),
      to: new Date('2026-12-04T00:00:00.000Z'),
    });
    expect(page.items.map((item) => item.checkout.toState().id)).toEqual(['chk_3', 'chk_2']);
    expect(page.counts).toEqual({ pending: 0, paid: 0, failed: 1, expired: 1 });
  });

  it('exports every checkout the filters keep, without paging (#217)', async () => {
    const list = setup();
    const all = await list.export({ query: 'acme' });
    expect(all.map((item) => item.checkout.toState().id)).toEqual(['chk_4', 'chk_3', 'chk_1']);
    expect(all[0]?.organization.name).toBe('Acme');
    const dated = await list.export({ status: 'EXPIRED', to: new Date('2026-12-03T00:00:00Z') });
    expect(dated.map((item) => item.checkout.toState().id)).toEqual(['chk_2']);
  });

  it('refuses an export beyond its row cap rather than cutting it short (#217)', async () => {
    const sales = new InMemorySales();
    for (let index = 0; index <= SALES_EXPORT_MAX_ROWS; index += 1) {
      const id = `chk_${String(index).padStart(6, '0')}`;
      sales.checkouts.set(id, checkout(id, 'org_acme', 'PAID'));
    }
    const list = new ListSalesCheckouts(sales, new FakeCustomerDirectory());
    await expect(list.export({})).rejects.toBeInstanceOf(SalesExportTooLargeError);
    sales.checkouts.delete('chk_000000');
    await expect(list.export({})).resolves.toHaveLength(SALES_EXPORT_MAX_ROWS);
  });

  it('finds nothing when the search names no organization', async () => {
    const page = await setup().execute({ query: 'nobody' });
    expect(page.items).toEqual([]);
    expect(page.counts).toEqual({ pending: 0, paid: 0, failed: 0, expired: 0 });
  });

  it('keeps a checkout whose organization is gone', async () => {
    const sales = new InMemorySales();
    sales.checkouts.set('chk_9', checkout('chk_9', 'org_gone', 'PAID'));
    const page = await new ListSalesCheckouts(sales, new FakeCustomerDirectory()).execute({});
    expect(page.items[0]?.organization).toEqual({
      id: 'org_gone',
      name: null,
      ownerEmail: null,
      logoUrl: null,
    });
  });
});
