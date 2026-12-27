import { AesGcmSecretCipher } from '@pilo/encryption';
import { describe, expect, it } from 'vitest';
import { EmailNotConfiguredError, UnknownEmailTypeError } from '../domain/errors.js';
import { DeliverEmail } from './deliver-email.js';
import { ListEmailTemplates } from './list-email-templates.js';
import { DELIVER_EMAIL_JOB } from './notifications.constants.js';
import type { EmailDeliveryJob, OutgoingEmail } from './notifications.types.js';
import { PutEmailTemplate } from './put-email-template.js';
import { QueueEmail } from './queue-email.js';
import { SendTestEmail } from './send-test-email.js';
import {
  AnySmtpDestination,
  InMemoryEmailSettings,
  InMemoryEmailTemplates,
  RecordingEmailTransport,
  RecordingJobQueue,
  ReversibleCipher,
} from './testing.js';
import { UpdateEmailSettings } from './update-email-settings.js';

const now = new Date('2026-10-01T10:00:00Z');
const reversibleCipher = new ReversibleCipher();
const settingsInput = {
  smtpHost: 'smtp.example.com',
  smtpPort: 587,
  smtpSecure: false,
  smtpUsername: 'apikey',
  smtpPassword: 'p4ssword',
  fromAddress: 'hello@example.com',
  fromName: 'Example',
  defaultLocale: 'fr',
};
const contactEmail = {
  type: 'contact_message_received' as const,
  to: 'team@example.com',
  variables: { name: 'Ada', email: 'ada@example.com', topic: 'PRESS', message: '<b>Hi</b>' },
};

function setup() {
  const settings = new InMemoryEmailSettings();
  const templates = new InMemoryEmailTemplates();
  const transport = new RecordingEmailTransport();
  return {
    settings,
    templates,
    transport,
    update: new UpdateEmailSettings(
      settings,
      reversibleCipher,
      new AnySmtpDestination(),
      () => now,
    ),
    deliver: new DeliverEmail(settings, templates, transport, reversibleCipher),
  };
}

describe('UpdateEmailSettings', () => {
  it('encrypts the password and keeps it when omitted, removes it when null', async () => {
    const { update, settings } = setup();
    await update.execute(settingsInput);
    expect(settings.state?.encryptedSmtpPassword).toBe('enc(p4ssword)');
    const { smtpPassword: _omitted, ...withoutPassword } = settingsInput;
    await update.execute({ ...withoutPassword, smtpPort: 465 });
    expect(settings.state).toMatchObject({ smtpPort: 465, encryptedSmtpPassword: 'enc(p4ssword)' });
    await update.execute({ ...settingsInput, smtpPassword: null });
    expect(settings.state?.encryptedSmtpPassword).toBeNull();
  });
});

// The delivery job QueueEmail enqueues for an email.
async function queued(email: OutgoingEmail): Promise<EmailDeliveryJob> {
  const jobs = new RecordingJobQueue();
  await new QueueEmail(jobs, reversibleCipher).execute(email);
  return jobs.jobs[0]?.data as EmailDeliveryJob;
}

describe('QueueEmail', () => {
  it('enqueues a delivery job with the email sealed', async () => {
    const jobs = new RecordingJobQueue();
    await new QueueEmail(jobs, reversibleCipher).execute(contactEmail);
    expect(jobs.jobs).toEqual([
      {
        name: DELIVER_EMAIL_JOB.name,
        data: {
          type: 'contact_message_received',
          sealed: reversibleCipher.encrypt(
            JSON.stringify({ to: contactEmail.to, variables: contactEmail.variables }),
          ),
        },
      },
    ]);
  });

  it('keeps the recipient and the variables out of the job in clear', async () => {
    const jobs = new RecordingJobQueue();
    const cipher = new AesGcmSecretCipher(Buffer.alloc(32, 1));
    await new QueueEmail(jobs, cipher).execute(contactEmail);
    // '@' and '<' never appear in the cipher's base64url output.
    const stored = JSON.stringify(jobs.jobs[0]?.data);
    expect(stored).not.toContain('team@example.com');
    expect(stored).not.toContain('ada@example.com');
    expect(stored).not.toContain('<b>Hi</b>');
    expect(stored).not.toContain('@');
  });

  it('rejects unknown types', async () => {
    await expect(
      new QueueEmail(new RecordingJobQueue(), reversibleCipher).execute({
        ...contactEmail,
        type: 'nope' as never,
      }),
    ).rejects.toThrow(UnknownEmailTypeError);
  });
});

describe('DeliverEmail', () => {
  it('fails (and is retried) until the instance is configured', async () => {
    await expect(setup().deliver.execute(await queued(contactEmail))).rejects.toThrow(
      EmailNotConfiguredError,
    );
  });

  it('renders the built-in template in the default locale with decrypted credentials', async () => {
    const { update, deliver, transport } = setup();
    await update.execute(settingsInput);
    await deliver.execute(await queued(contactEmail));
    expect(transport.sent).toHaveLength(1);
    const [{ connection, message }] = transport.sent as [(typeof transport.sent)[number]];
    expect(connection).toEqual({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      username: 'apikey',
      password: 'p4ssword',
    });
    expect(message.subject).toBe('Nouveau message de contact de ada@example.com');
    expect(message.html).toContain('&lt;b&gt;Hi&lt;/b&gt;');
    expect(message.from).toEqual({ address: 'hello@example.com', name: 'Example' });
  });

  it('prefers the instance override in the requested locale', async () => {
    const { update, deliver, transport, templates } = setup();
    await update.execute(settingsInput);
    await new PutEmailTemplate(templates, () => now).execute({
      type: 'contact_message_received',
      locale: 'de',
      content: {
        subject: 'Neue Nachricht von {{name}}',
        text: '{{message}}',
        html: '<p>{{message}}</p>',
      },
    });
    await deliver.execute(await queued({ ...contactEmail, locale: 'de' }));
    expect(transport.sent[0]?.message.subject).toBe('Neue Nachricht von Ada');
  });
});

describe('ListEmailTemplates', () => {
  it('lists built-in templates and overrides', async () => {
    const templates = new InMemoryEmailTemplates();
    await new PutEmailTemplate(templates, () => now).execute({
      type: 'contact_message_received',
      locale: 'en',
      content: { subject: 'Custom', text: 'x', html: 'x' },
    });
    const listed = await new ListEmailTemplates(templates).execute();
    expect(listed.map((template) => [template.type, template.locale, template.customized])).toEqual(
      [
        ['access_request_accepted', 'en', false],
        ['access_request_accepted', 'fr', false],
        ['access_request_received', 'en', false],
        ['access_request_received', 'fr', false],
        ['access_request_refused', 'en', false],
        ['access_request_refused', 'fr', false],
        ['contact_message_received', 'en', true],
        ['contact_message_received', 'fr', false],
        ['early_access_invitation', 'en', false],
        ['early_access_invitation', 'fr', false],
        ['email_change_code', 'en', false],
        ['email_change_code', 'fr', false],
        ['email_changed', 'en', false],
        ['email_changed', 'fr', false],
        ['email_verification_code', 'en', false],
        ['email_verification_code', 'fr', false],
        ['operator_purchase_completed', 'en', false],
        ['operator_purchase_completed', 'fr', false],
        ['operator_purchase_refunded', 'en', false],
        ['operator_purchase_refunded', 'fr', false],
        ['operator_subscription_canceled', 'en', false],
        ['operator_subscription_canceled', 'fr', false],
        ['operator_subscription_past_due', 'en', false],
        ['operator_subscription_past_due', 'fr', false],
        ['operator_subscription_renewed', 'en', false],
        ['operator_subscription_renewed', 'fr', false],
        ['operator_subscription_started', 'en', false],
        ['operator_subscription_started', 'fr', false],
        ['organization_invitation', 'en', false],
        ['organization_invitation', 'fr', false],
        ['password_changed', 'en', false],
        ['password_changed', 'fr', false],
        ['password_reset', 'en', false],
        ['password_reset', 'fr', false],
        ['project_access_request_accepted', 'en', false],
        ['project_access_request_accepted', 'fr', false],
        ['project_access_request_received', 'en', false],
        ['project_access_request_received', 'fr', false],
        ['project_access_request_refused', 'en', false],
        ['project_access_request_refused', 'fr', false],
        ['project_invitation', 'en', false],
        ['project_invitation', 'fr', false],
        ['sign_in_method_linked', 'en', false],
        ['sign_in_method_linked', 'fr', false],
        ['sign_in_method_unlinked', 'en', false],
        ['sign_in_method_unlinked', 'fr', false],
        ['two_factor_disabled', 'en', false],
        ['two_factor_disabled', 'fr', false],
        ['two_factor_enabled', 'en', false],
        ['two_factor_enabled', 'fr', false],
      ],
    );
  });
});

describe('SendTestEmail', () => {
  it('requires configured settings', async () => {
    const { settings, transport } = setup();
    await expect(
      new SendTestEmail(settings, transport, reversibleCipher).execute({ to: 'a@example.com' }),
    ).rejects.toThrow(EmailNotConfiguredError);
  });
});
