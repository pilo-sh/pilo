import { describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import { EarlyAccessRequestNotFoundError } from '../domain/errors.js';
import { DescribeEarlyAccessProject } from './describe-early-access-project.js';
import {
  CountingRateLimiter,
  InMemoryEarlyAccessRequests,
  InMemoryEarlyAccessSettings,
} from './testing.js';

const createdAt = new Date('2026-10-01T10:00:00Z');
const now = new Date('2026-10-01T10:05:00Z');

function setup() {
  const requests = new InMemoryEarlyAccessRequests();
  const request = EarlyAccessRequest.submit({
    id: 'ear_01',
    email: 'ada@example.com',
    locale: 'fr',
    referralCode: 'aaaa1111',
    now: createdAt,
  });
  requests.rows.set(request.id, request.toState());
  const useCase = new DescribeEarlyAccessProject(
    requests,
    new InMemoryEarlyAccessSettings(),
    new CountingRateLimiter(),
    () => now,
  );
  return { requests, useCase };
}

describe('DescribeEarlyAccessProject', () => {
  it('stores the idea and blocker of an existing request', async () => {
    const { useCase, requests } = setup();
    await useCase.execute({ requestId: 'ear_01', idea: 'A booking app', clientIp: '203.0.113.7' });
    await useCase.execute({ requestId: 'ear_01', blocker: 'Budget', clientIp: '203.0.113.7' });
    expect(requests.rows.get('ear_01')).toMatchObject({
      idea: 'A booking app',
      blocker: 'Budget',
      updatedAt: now,
    });
  });

  it('fails on an unknown request', async () => {
    const { useCase } = setup();
    await expect(
      useCase.execute({ requestId: 'ear_missing', idea: 'x', clientIp: '203.0.113.7' }),
    ).rejects.toThrow(EarlyAccessRequestNotFoundError);
  });
});
