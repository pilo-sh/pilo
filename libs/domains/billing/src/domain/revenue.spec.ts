import { describe, expect, it } from 'vitest';
import { monthlyAmount } from './revenue.js';

const price = (amount: number, interval: 'month' | 'year', intervalCount = 1) => ({
  type: 'recurring' as const,
  amount,
  currency: 'EUR',
  interval,
  intervalCount,
  active: true,
});

describe('monthlyAmount', () => {
  it('normalizes a plan to a month, for its whole quantity', () => {
    expect(monthlyAmount(price(2900, 'month'), 1)).toBe(2900);
    expect(monthlyAmount(price(2900, 'month'), 3)).toBe(8700);
    expect(monthlyAmount(price(29_900, 'year'), 1)).toBe(2492);
    expect(monthlyAmount(price(9000, 'month', 3), 1)).toBe(3000);
    expect(monthlyAmount(price(48_000, 'year', 2), 1)).toBe(2000);
  });
});
