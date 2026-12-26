import { describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import { GetEarlyAccessStatus } from './get-early-access-status.js';
import { InMemoryEarlyAccessRequests } from './testing.js';

const now = new Date('2026-12-26T10:00:00Z');

function setup() {
  const requests = new InMemoryEarlyAccessRequests();
  const request = EarlyAccessRequest.submit({
    id: 'ear_1',
    email: 'ada@example.com',
    locale: 'fr',
    referralCode: 'aaaa1111',
    now,
  });
  requests.rows.set(request.id, request.toState());
  return { requests, request, status: new GetEarlyAccessStatus(requests) };
}

describe('GetEarlyAccessStatus', () => {
  it('reads a request not invited yet as pending, whatever the case of the address', async () => {
    const { status } = setup();
    await expect(status.execute({ email: 'Ada@Example.com' })).resolves.toBe('pending');
  });

  it('reads an invited request as invited', async () => {
    const { requests, request, status } = setup();
    request.invite(now);
    requests.rows.set(request.id, request.toState());
    await expect(status.execute({ email: 'ada@example.com' })).resolves.toBe('invited');
  });

  it('reads null for an address without a request, or one that is not an address', async () => {
    const { status } = setup();
    await expect(status.execute({ email: 'grace@example.com' })).resolves.toBeNull();
    await expect(status.execute({ email: 'not an address' })).resolves.toBeNull();
  });
});
