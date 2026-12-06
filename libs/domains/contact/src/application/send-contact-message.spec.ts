import { type RateLimiter, RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import type { ContactMessage } from '../domain/contact-message.js';
import { ContactTopicNotAllowedError } from '../domain/errors.js';
import { CONTACT_RATE_LIMITS } from './contact.constants.js';
import { SendContactMessage } from './send-contact-message.js';
import {
  InMemoryContactSettings,
  InMemoryContactTopics,
  RecordingTeamNotifier,
} from './testing.js';

const now = new Date('2026-10-01T10:00:00Z');
const input = {
  name: 'Ada',
  email: 'ada@example.com',
  topic: 'PROJECT',
  message: 'I would like to build an app',
  clientIp: '203.0.113.7',
};

function setup(rateLimiter: RateLimiter = { consume: async () => {} }, recipients: string[] = []) {
  const stored: ContactMessage[] = [];
  const notifier = new RecordingTeamNotifier();
  const useCase = new SendContactMessage(
    { insert: async (message) => void stored.push(message), list: async () => [] },
    new InMemoryContactTopics(['PROJECT']),
    new InMemoryContactSettings(recipients),
    notifier,
    rateLimiter,
    () => now,
  );
  return { stored, useCase, notifier };
}

describe('SendContactMessage', () => {
  it('stores the message with a contact message id', async () => {
    const { stored, useCase } = setup();
    const message = await useCase.execute(input);
    expect(message.id).toMatch(/^ctm_/);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.toState()).toMatchObject({ topic: 'PROJECT', createdAt: now });
  });

  it('checks the IP then the normalized address limits', async () => {
    const consumed: string[] = [];
    const { useCase } = setup({
      consume: async (rule, subject) => void consumed.push(`${rule.name}:${subject}`),
    });
    await useCase.execute({ ...input, email: ' ADA@example.com ' });
    expect(consumed).toEqual([
      `${CONTACT_RATE_LIMITS.perIp.name}:203.0.113.7`,
      `${CONTACT_RATE_LIMITS.perEmail.name}:ada@example.com`,
    ]);
  });

  it('notifies nobody until recipients are configured', async () => {
    const { useCase, notifier } = setup();
    await useCase.execute(input);
    expect(notifier.notifications).toHaveLength(0);
  });

  it('notifies the configured team recipients', async () => {
    const { useCase, notifier } = setup(undefined, ['team@example.com']);
    const message = await useCase.execute(input);
    expect(notifier.notifications).toEqual([
      { message: message.toState(), recipients: ['team@example.com'] },
    ]);
  });

  it('keeps the message when the notification fails', async () => {
    const { useCase, notifier, stored } = setup(undefined, ['team@example.com']);
    notifier.failing = true;
    await expect(useCase.execute(input)).resolves.toBeDefined();
    expect(stored).toHaveLength(1);
  });

  it('rejects a topic outside the instance whitelist', async () => {
    const { stored, useCase } = setup();
    await expect(useCase.execute({ ...input, topic: 'PRESS' })).rejects.toThrow(
      ContactTopicNotAllowedError,
    );
    expect(stored).toHaveLength(0);
  });

  it('stores nothing when rate limited', async () => {
    const { stored, useCase } = setup({
      consume: async (rule) => {
        throw new RateLimitExceededError(rule.name, 60);
      },
    });
    await expect(useCase.execute(input)).rejects.toThrow(RateLimitExceededError);
    expect(stored).toHaveLength(0);
  });
});
