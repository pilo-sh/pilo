import { describe, expect, it } from 'vitest';
import { EmailSettings } from '../domain/email-settings.js';
import { OperatorNotificationPreferences } from '../domain/operator-notification-preferences.js';
import { formatAmount, NotifyOperators } from './notify-operators.js';
import { OperatorNotifications } from './operator-notifications.js';
import type { OperatorEvent, OutgoingEmail, QueueEmailOptions } from './notifications.types.js';
import {
  FixedOperatorEventDetails,
  InMemoryEmailSettings,
  InMemoryOperatorCursor,
  InMemoryOperatorEventFeed,
  InMemoryOperatorPreferences,
  InMemoryOperatorRecipients,
} from './testing.js';

const now = new Date('2026-12-27T12:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

class RecordingQueueEmail {
  readonly queued: { email: OutgoingEmail; options: QueueEmailOptions | undefined }[] = [];

  async execute(email: OutgoingEmail, options?: QueueEmailOptions) {
    this.queued.push({ email, options });
  }
}

const event = (id: string, type: string, minutes: number, data = {}): OperatorEvent => ({
  id,
  type,
  data: { organizationId: 'org_a', ...data },
  occurredAt: minutesAgo(minutes),
});

async function setUp() {
  const feed = new InMemoryOperatorEventFeed();
  const cursor = new InMemoryOperatorCursor();
  const preferences = new InMemoryOperatorPreferences();
  const recipients = new InMemoryOperatorRecipients();
  const settings = new InMemoryEmailSettings();
  await settings.save(
    EmailSettings.configure({
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpSecure: false,
      smtpUsername: null,
      encryptedSmtpPassword: null,
      fromAddress: 'hello@example.com',
      fromName: null,
      defaultLocale: 'en',
      now,
    }),
  );
  const queueEmail = new RecordingQueueEmail();
  const notify = new NotifyOperators(
    {
      feed,
      cursor,
      preferences,
      recipients,
      details: new FixedOperatorEventDetails(),
      settings,
      queueEmail,
    },
    () => now,
  );
  const subscribe = async (adminId: string, events: Record<string, boolean>) => {
    const chosen = OperatorNotificationPreferences.none(adminId, now);
    chosen.update(events, now);
    await preferences.save(chosen);
  };
  return { feed, cursor, recipients, settings, queueEmail, notify, subscribe };
}

describe('OperatorNotifications (#544)', () => {
  it('starts with every event off, and changes only the events given', async () => {
    const notifications = new OperatorNotifications(new InMemoryOperatorPreferences(), () => now);
    expect(Object.values((await notifications.get('adm_a')).events)).not.toContain(true);
    await notifications.update('adm_a', { 'subscription.canceled': true });
    const updated = await notifications.update('adm_a', { 'purchase.completed': true });
    expect(updated.events).toMatchObject({
      'subscription.canceled': true,
      'purchase.completed': true,
      'subscription.started': false,
    });
    expect((await notifications.get('adm_b')).events['subscription.canceled']).toBe(false);
  });
});

describe('NotifyOperators (#544)', () => {
  it('starts from now on its first run: nobody is told about the past', async () => {
    const { feed, cursor, queueEmail, notify, subscribe, recipients } = await setUp();
    await subscribe('adm_a', { 'subscription.started': true });
    recipients.emails.set('adm_a', 'ada@example.com');
    feed.events.push(event('evt_1', 'subscription.started', 60));
    await notify.execute();
    expect(cursor.cursor).toEqual({ occurredAt: now, eventId: '' });
    expect(queueEmail.queued).toEqual([]);
  });

  it('emails each admin who asked for the event, once per event and admin', async () => {
    const { feed, cursor, queueEmail, notify, subscribe, recipients } = await setUp();
    cursor.cursor = { occurredAt: minutesAgo(10), eventId: '' };
    await subscribe('adm_a', { 'subscription.canceled': true });
    await subscribe('adm_b', { 'purchase.completed': true });
    // Asked, but no longer administers the application.
    await subscribe('adm_gone', { 'subscription.canceled': true });
    recipients.emails.set('adm_a', 'ada@example.com');
    recipients.emails.set('adm_b', 'bob@example.com');
    feed.events.push(
      event('evt_1', 'subscription.canceled', 5, {
        cancellation: { reason: 'too_expensive', comment: null },
      }),
      // Not a sales event.
      event('evt_2', 'member.joined', 4),
      // Too recent: waits for the next tick.
      event('evt_3', 'purchase.completed', 0),
    );
    await notify.execute();
    expect(queueEmail.queued).toEqual([
      {
        email: {
          type: 'operator_subscription_canceled',
          to: 'ada@example.com',
          variables: {
            organizationName: 'Acme',
            productName: 'Pro',
            amount: '29.00 EUR',
            eventType: 'subscription.canceled',
            occurredAt: minutesAgo(5).toISOString(),
            cancellationReason: 'too_expensive',
            cancellationComment: '-',
          },
        },
        options: { singletonKey: 'operator:evt_1:adm_a' },
      },
    ]);
    expect(cursor.cursor).toEqual({ occurredAt: minutesAgo(5), eventId: 'evt_1' });
    // Read again: nothing new.
    await notify.execute();
    expect(queueEmail.queued).toHaveLength(1);
  });

  it('passes the events over without email settings', async () => {
    const { feed, cursor, queueEmail, notify, subscribe, recipients, settings } = await setUp();
    settings.state = null;
    cursor.cursor = { occurredAt: minutesAgo(10), eventId: '' };
    await subscribe('adm_a', { 'purchase.completed': true });
    recipients.emails.set('adm_a', 'ada@example.com');
    feed.events.push(event('evt_1', 'purchase.completed', 5));
    await notify.execute();
    expect(queueEmail.queued).toEqual([]);
    expect(cursor.cursor?.eventId).toBe('evt_1');
  });

  it('writes amounts in their currency', () => {
    expect(formatAmount({ amount: 2900, currency: 'EUR' })).toBe('29.00 EUR');
    expect(formatAmount({ amount: 500, currency: 'JPY' })).toBe('500 JPY');
  });
});
