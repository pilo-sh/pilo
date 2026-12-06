import { describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import { ListEarlyAccessRequests } from './list-early-access-requests.js';
import { InMemoryEarlyAccessRequests } from './testing.js';

const now = new Date('2026-10-01T10:00:00Z');

describe('ListEarlyAccessRequests', () => {
  it('pages the requests newest first, with their referrals', async () => {
    const requests = new InMemoryEarlyAccessRequests();
    for (const [id, code, referredByCode] of [
      ['ear_1', 'aaaa1111', undefined],
      ['ear_2', 'bbbb2222', 'aaaa1111'],
      ['ear_3', 'cccc3333', undefined],
    ] as const) {
      const request = EarlyAccessRequest.submit({
        id,
        email: `${id}@example.com`,
        locale: 'fr',
        referralCode: code,
        referredByCode,
        now,
      });
      requests.rows.set(id, request.toState());
    }
    const list = new ListEarlyAccessRequests(requests);

    const first = await list.execute({ limit: 2 });
    expect(first.items.map((item) => [item.request.id, item.referrals])).toEqual([
      ['ear_3', 0],
      ['ear_2', 0],
    ]);
    expect(first.nextCursor).toBe('ear_2');
    const second = await list.execute({ limit: 2, before: 'ear_2' });
    expect(second.items.map((item) => [item.request.id, item.referrals])).toEqual([['ear_1', 1]]);
    expect(second.nextCursor).toBeNull();
    expect((await list.execute({ limit: 5, status: 'invited' })).items).toEqual([]);
  });
});
