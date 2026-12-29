import { RateLimitExceededError, type RateLimitRule } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import { ApplicationEmailInvalidError, EmailNotConfiguredError } from '../domain/errors.js';
import { DeliverApplicationEmail } from './deliver-application-email.js';
import {
  APPLICATION_EMAIL_RATE_LIMITS,
  DELIVER_APPLICATION_EMAIL_JOB,
} from './notifications.constants.js';
import type { ApplicationEmailJob } from './notifications.types.js';
import { SendApplicationEmail } from './send-application-email.js';
import {
  AnySmtpDestination,
  InMemoryEmailSettings,
  RecordingEmailTransport,
  RecordingJobQueue,
  ReversibleCipher,
} from './testing.js';
import { UpdateEmailSettings } from './update-email-settings.js';

const email = {
  to: 'Ada@example.com',
  subject: 'Report {{of}} the day',
  text: 'Total: 12',
  html: '<p>Total: <b>12</b> {{total}}</p>',
};

const API_KEY_ID = 'key_1';

async function setup({ configured = true, refused = '' } = {}) {
  const settings = new InMemoryEmailSettings();
  const cipher = new ReversibleCipher();
  if (configured) {
    await new UpdateEmailSettings(settings, cipher, new AnySmtpDestination()).execute({
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpSecure: false,
      smtpUsername: null,
      smtpPassword: null,
      fromAddress: 'hello@example.com',
      fromName: 'Acme',
      defaultLocale: 'en',
    });
  }
  const jobs = new RecordingJobQueue();
  const hits: [string, string][] = [];
  const limiter = {
    consume: async (rule: RateLimitRule, subject: string) => {
      hits.push([rule.name, subject]);
      if (rule.name === refused) {
        throw new RateLimitExceededError(rule.name, 60);
      }
    },
  };
  const transport = new RecordingEmailTransport();
  return {
    jobs,
    hits,
    transport,
    send: new SendApplicationEmail(settings, jobs, cipher, limiter),
    deliver: new DeliverApplicationEmail(settings, transport, cipher),
  };
}

describe('SendApplicationEmail', () => {
  it('queues the email sealed, and delivers it as it was written', async () => {
    const { jobs, hits, transport, send, deliver } = await setup();
    await send.execute(email, API_KEY_ID);
    expect(jobs.jobs.map((job) => job.name)).toEqual([DELIVER_APPLICATION_EMAIL_JOB.name]);
    expect(Object.keys(jobs.jobs[0]?.data ?? {})).toEqual(['sealed']);
    expect(hits).toEqual([
      ['emails.send.recipient', 'ada@example.com'],
      ['emails.send.api-key', API_KEY_ID],
      ['emails.send.instance', 'instance'],
    ]);

    await deliver.execute(jobs.jobs[0]?.data as ApplicationEmailJob);
    expect(transport.sent.map(({ message }) => message)).toEqual([
      { from: { address: 'hello@example.com', name: 'Acme' }, ...email },
    ]);
  });

  it('refuses at once without email settings', async () => {
    const { jobs, hits, send } = await setup({ configured: false });
    await expect(send.execute(email, API_KEY_ID)).rejects.toThrow(EmailNotConfiguredError);
    expect(jobs.jobs).toEqual([]);
    expect(hits).toEqual([]);
  });

  it.each([
    { to: 'nobody' },
    { to: 'ada@example.com, bob@example.com' },
    { subject: 'Hello\r\nBcc: bob@example.com' },
    { subject: ' ' },
    { text: '' },
    { html: '' },
  ])('refuses %o', async (over) => {
    const { jobs, send } = await setup();
    await expect(send.execute({ ...email, ...over }, API_KEY_ID)).rejects.toThrow(
      ApplicationEmailInvalidError,
    );
    expect(jobs.jobs).toEqual([]);
  });

  it.each(Object.values(APPLICATION_EMAIL_RATE_LIMITS))(
    'queues nothing beyond the $name limit, and counts no wider one',
    async ({ name }) => {
      const { jobs, hits, send } = await setup({ refused: name });
      await expect(send.execute(email, API_KEY_ID)).rejects.toThrow(RateLimitExceededError);
      expect(jobs.jobs).toEqual([]);
      expect(hits.at(-1)?.[0]).toBe(name);
    },
  );
});
