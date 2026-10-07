import { describe, expect, it } from 'vitest';
import { createAdapterLog } from './adapter-log.js';

const SENTINEL = 'sentinel-adapter-5be1';

describe('billing-stripe log lines (#70)', () => {
  it('redacts before writing, keeping the request line', () => {
    const lines: string[] = [];
    createAdapterLog(true, (line) => lines.push(line))({
      method: 'POST',
      path: '/v1/operations/create-checkout',
      status: 200,
      authorization: `Bearer ${SENTINEL}`,
      credentials: { apiSecret: SENTINEL },
      checkoutUrl: `https://checkout.example/${SENTINEL}`,
    });
    expect(lines.join('')).not.toContain(SENTINEL);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      service: 'billing-stripe',
      method: 'POST',
      path: '/v1/operations/create-checkout',
      status: 200,
    });
  });

  it('writes nothing below info', () => {
    const lines: string[] = [];
    createAdapterLog(false, (line) => lines.push(line))({ message: 'quiet' });
    expect(lines).toEqual([]);
  });
});
