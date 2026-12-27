import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { OutboundGate } from '@pilo/outbound';
import {
  clearReceivedEmails,
  receivedEmailText,
  testDatabaseUrl,
  testMailpit,
  truncateAllTables,
  waitForEmails,
} from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { EmailSettings } from '../domain/email-settings.js';
import { EmailTemplate } from '../domain/email-template.js';
import { EmailDeliveryFailedError } from '../domain/errors.js';
import { GatedSmtpDestinations } from './gated-smtp-destinations.js';
import { NodemailerEmailTransport } from './nodemailer-email-transport.js';
import { PostgresEmailSettingsRepository } from './postgres-email-settings.repository.js';
import { PostgresEmailTemplateRepository } from './postgres-email-template.repository.js';
import {
  PostgresOperatorNotificationCursor,
  PostgresOperatorNotificationPreferences,
} from './postgres-operator-notifications.js';
import { OperatorNotificationPreferences } from '../domain/operator-notification-preferences.js';

const now = new Date('2026-10-01T10:00:00.000Z');
function template(subject: string) {
  return EmailTemplate.define({
    type: 'contact_message_received',
    locale: 'en',
    content: { subject, text: 'x', html: 'y' },
    now,
  });
}

const message = {
  from: { address: 'hello@example.com', name: 'Example' },
  to: 'team@example.com',
  subject: 'Hello',
  text: 'Plain body',
  html: '<p>HTML body</p>',
};

describe('NodemailerEmailTransport', () => {
  // A self-hosted instance: Mailpit is on a private address, as a local relay is.
  const transport = new NodemailerEmailTransport(
    new GatedSmtpDestinations(new OutboundGate('operator-choice')),
  );
  const mailpit = testMailpit();

  beforeEach(() => clearReceivedEmails(mailpit));

  it('delivers through a real SMTP server', async () => {
    await transport.send(
      {
        host: mailpit.smtpHost,
        port: mailpit.smtpPort,
        secure: false,
        username: null,
        password: null,
      },
      message,
    );
    const [email] = await waitForEmails(mailpit, 1);
    expect(email).toMatchObject({
      Subject: 'Hello',
      To: [{ Address: 'team@example.com' }],
      From: { Address: 'hello@example.com', Name: 'Example' },
    });
    expect(await receivedEmailText(mailpit, email?.ID ?? '')).toContain('HTML body');
  });

  it('reports an unreachable server with a code only', async () => {
    const error = await transport
      .send(
        { host: '127.0.0.1', port: 1, secure: false, username: 'u', password: 'secret-password' },
        message,
      )
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmailDeliveryFailedError);
    expect((error as Error).message).not.toContain('secret-password');
  });
});

describe('notifications repositories', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const settings = new PostgresEmailSettingsRepository(db);
  const templates = new PostgresEmailTemplateRepository(db);
  const preferences = new PostgresOperatorNotificationPreferences(db);
  const cursor = new PostgresOperatorNotificationCursor(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('stores the single settings row', async () => {
    expect(await settings.get()).toBeNull();
    const configured = EmailSettings.configure({
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpSecure: false,
      smtpUsername: 'apikey',
      encryptedSmtpPassword: 'enc:v1:a:b:c',
      fromAddress: 'hello@example.com',
      fromName: null,
      defaultLocale: 'fr',
      now,
    });
    await settings.save(configured);
    await settings.save(configured);
    expect((await settings.get())?.toState()).toEqual(configured.toState());
  });

  it('upserts and deletes template overrides', async () => {
    await templates.save(template('First'));
    await templates.save(template('Second'));
    expect((await templates.find('contact_message_received', 'en'))?.content.subject).toBe(
      'Second',
    );
    expect(await templates.list()).toHaveLength(1);
    await expect(templates.delete('contact_message_received', 'en')).resolves.toBe(true);
    await expect(templates.delete('contact_message_received', 'en')).resolves.toBe(false);
  });

  it("keeps each admin's sales emails and finds who asked for an event (#544)", async () => {
    const ada = OperatorNotificationPreferences.none('adm_ada', now);
    ada.update({ 'subscription.canceled': true }, now);
    await preferences.save(ada);
    const bob = OperatorNotificationPreferences.none('adm_bob', now);
    await preferences.save(bob);
    bob.update({ 'subscription.canceled': true, 'purchase.completed': true }, now);
    await preferences.save(bob);
    expect((await preferences.find('adm_bob'))?.toState().events).toMatchObject({
      'subscription.canceled': true,
      'purchase.completed': true,
      'subscription.started': false,
    });
    await expect(preferences.find('adm_nobody')).resolves.toBeNull();
    await expect(preferences.subscribersOf('subscription.canceled')).resolves.toEqual([
      'adm_ada',
      'adm_bob',
    ]);
    await expect(preferences.subscribersOf('purchase.completed')).resolves.toEqual(['adm_bob']);
    await expect(preferences.subscribersOf('purchase.refunded')).resolves.toEqual([]);
  });

  it('keeps one cursor per application (#544)', async () => {
    await expect(cursor.get()).resolves.toBeNull();
    await cursor.save({ occurredAt: now, eventId: '' });
    await cursor.save({ occurredAt: now, eventId: 'evt_1' });
    await expect(cursor.get()).resolves.toEqual({ occurredAt: now, eventId: 'evt_1' });
  });
});
