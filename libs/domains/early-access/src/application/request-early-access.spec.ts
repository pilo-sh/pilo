import { RateLimitExceededError } from '@pilo-platform/rate-limit';
import { describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import { EarlyAccessProfileNotAllowedError } from '../domain/errors.js';
import { RequestEarlyAccess } from './request-early-access.js';
import {
  CountingRateLimiter,
  InMemoryEarlyAccessProfiles,
  InMemoryEarlyAccessRequests,
  InMemoryEarlyAccessSettings,
} from './testing.js';

const now = new Date('2026-10-01T10:00:00Z');

function setup(codes: string[] = ['aaaa1111', 'bbbb2222', 'cccc3333']) {
  const requests = new InMemoryEarlyAccessRequests();
  const rateLimiter = new CountingRateLimiter();
  const queue = [...codes];
  let sequence = 0;
  const generator = {
    generate: () => queue.shift() ?? `dddd${String((sequence += 1)).padStart(4, '0')}`,
  };
  const useCase = new RequestEarlyAccess(
    requests,
    new InMemoryEarlyAccessProfiles(['FREELANCE', 'SMB']),
    new InMemoryEarlyAccessSettings('https://example.com/r/{code}'),
    rateLimiter,
    generator,
    () => now,
  );
  return { requests, rateLimiter, useCase };
}

const input = { email: 'ada@example.com', locale: 'fr', clientIp: '203.0.113.7' };

describe('RequestEarlyAccess', () => {
  it('creates a request with a personal referral code', async () => {
    const { useCase, requests } = setup();
    const result = await useCase.execute({
      ...input,
      profile: 'FREELANCE',
      referredByCode: 'zzzz9999',
    });
    expect(result.created).toBe(true);
    expect(result.request.toState()).toMatchObject({
      email: 'ada@example.com',
      referralCode: 'aaaa1111',
      referredByCode: 'zzzz9999',
      profile: 'FREELANCE',
    });
    expect(requests.rows.size).toBe(1);
  });

  it('exposes the referral URL built from the instance template', async () => {
    const { useCase } = setup();
    const result = await useCase.execute(input);
    expect(result.referralUrl).toBe('https://example.com/r/aaaa1111');
  });

  it('rejects a profile outside the instance whitelist without storing anything', async () => {
    const { useCase, requests } = setup();
    await expect(useCase.execute({ ...input, profile: 'STARTUP' })).rejects.toThrow(
      EarlyAccessProfileNotAllowedError,
    );
    expect(requests.rows.size).toBe(0);
  });

  it('returns the same request and referral code when the address asks again', async () => {
    const { useCase, requests } = setup();
    const first = await useCase.execute(input);
    const second = await useCase.execute({ ...input, email: ' ADA@example.com', profile: 'SMB' });
    expect(second.created).toBe(false);
    expect(second.request.id).toBe(first.request.id);
    expect(second.request.toState().referralCode).toBe('aaaa1111');
    expect(second.request.toState().profile).toBe('SMB');
    expect(requests.rows.size).toBe(1);
  });

  it('retries with another code when the referral code is already taken', async () => {
    const { useCase, requests } = setup(['aaaa1111', 'aaaa1111', 'bbbb2222']);
    await useCase.execute(input);
    const other = await useCase.execute({ ...input, email: 'grace@example.com' });
    expect(other.request.toState().referralCode).toBe('bbbb2222');
    expect(requests.rows.size).toBe(2);
  });

  it('returns the concurrent winner when the same address was inserted meanwhile', async () => {
    const { useCase, requests } = setup();
    requests.concurrentInsert = EarlyAccessRequest.submit({
      id: 'ear_winner',
      email: 'ada@example.com',
      locale: 'en',
      referralCode: 'wwww7777',
      now,
    });
    const result = await useCase.execute(input);
    expect(result.created).toBe(false);
    expect(result.request.id).toBe('ear_winner');
    expect(result.request.toState().referralCode).toBe('wwww7777');
  });

  it('is limited per IP and per address before anything is stored', async () => {
    const { useCase, requests } = setup();
    for (let index = 0; index < 10; index += 1) {
      await useCase.execute({ ...input, email: `user${index}@example.com` });
    }
    await expect(useCase.execute({ ...input, email: 'late@example.com' })).rejects.toThrow(
      RateLimitExceededError,
    );
    expect(requests.rows.size).toBe(10);

    const perEmail = setup();
    for (let index = 0; index < 5; index += 1) {
      await perEmail.useCase.execute({ ...input, clientIp: `198.51.100.${index}` });
    }
    await expect(perEmail.useCase.execute({ ...input, clientIp: '198.51.100.99' })).rejects.toThrow(
      RateLimitExceededError,
    );
  });
});
