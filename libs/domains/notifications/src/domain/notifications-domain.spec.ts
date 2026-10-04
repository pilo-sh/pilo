import { describe, expect, it } from 'vitest';
import { DEFAULT_EMAIL_TEMPLATES } from './default-email-templates.constants.js';
import { EmailSettings } from './email-settings.js';
import { assertTemplateContent, EmailTemplate, renderEmailTemplate } from './email-template.js';
import { EmailSettingsInvalidError, EmailTemplateInvalidError } from './errors.js';

const now = new Date('2026-10-01T10:00:00Z');
const settings = {
  smtpHost: 'smtp.example.com',
  smtpPort: 587,
  smtpSecure: false,
  smtpUsername: 'apikey',
  encryptedSmtpPassword: 'enc:v1:x',
  fromAddress: 'hello@example.com',
  fromName: 'Example',
  defaultLocale: 'fr',
  now,
};

describe('renderEmailTemplate', () => {
  it('fills variables, escapes HTML and keeps the subject on one line', () => {
    const rendered = renderEmailTemplate(
      { subject: 'From {{name}}', text: 'Hi {{ name }}: {{message}}', html: '<p>{{message}}</p>' },
      { name: 'Ada\r\nBcc: evil@example.com', message: '<script>x</script> & co' },
    );
    expect(rendered.subject).toBe('From Ada Bcc: evil@example.com');
    expect(rendered.text).toBe('Hi Ada\r\nBcc: evil@example.com: <script>x</script> & co');
    expect(rendered.html).toBe('<p>&lt;script&gt;x&lt;/script&gt; &amp; co</p>');
  });

  it('renders missing variables as empty', () => {
    expect(renderEmailTemplate({ subject: 'a{{name}}b', text: 't', html: 'h' }, {}).subject).toBe(
      'ab',
    );
  });
});

describe('templates', () => {
  it('ships valid built-in templates', () => {
    for (const [type, locales] of Object.entries(DEFAULT_EMAIL_TEMPLATES)) {
      for (const content of Object.values(locales)) {
        expect(() =>
          assertTemplateContent(type as 'contact_message_received', content),
        ).not.toThrow();
      }
    }
  });

  it('rejects unknown variables, multi-line subjects and invalid locales', () => {
    const content = { subject: 'Hi', text: 'Body {{password}}', html: '<p>x</p>' };
    expect(() =>
      EmailTemplate.define({ type: 'contact_message_received', locale: 'en', content, now }),
    ).toThrow(/password/);
    expect(() =>
      EmailTemplate.define({
        type: 'contact_message_received',
        locale: 'en',
        content: { ...content, subject: 'a\nb', text: 'ok' },
        now,
      }),
    ).toThrow(EmailTemplateInvalidError);
    expect(() =>
      EmailTemplate.define({
        type: 'contact_message_received',
        locale: 'english',
        content: { ...content, text: 'ok' },
        now,
      }),
    ).toThrow(EmailTemplateInvalidError);
  });
});

describe('EmailSettings', () => {
  it('accepts valid settings', () => {
    expect(EmailSettings.configure(settings).toState()).toMatchObject({
      smtpHost: 'smtp.example.com',
      updatedAt: now,
    });
  });

  it.each([
    ['host', { smtpHost: 'smtp://example.com' }],
    ['port', { smtpPort: 70000 }],
    ['sender', { fromAddress: 'nope' }],
    ['sender name', { fromName: 'A\nB' }],
    ['locale', { defaultLocale: 'french' }],
  ])('rejects an invalid %s', (_label, overrides) => {
    expect(() => EmailSettings.configure({ ...settings, ...overrides })).toThrow(
      EmailSettingsInvalidError,
    );
  });
});
