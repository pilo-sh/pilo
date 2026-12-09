import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONSOLE_LOCALES } from '@/i18n/i18n.constants';
import { messagesOf } from '@/i18n/messages';
import { ERROR_MESSAGES } from '@/lib/errors.constants';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';
import type { ConsoleView } from '@/testing/console.types';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

// What the API answers (docs/SECURITY.md → Outbound connections). Its own message is for a
// developer reading the API; this one also holds an address, which the API never sends, to show
// that nothing of the answer but its code and its field is displayed.
const ADDRESS = '10.20.30.40';
const refusal = (code: string, field: string) => ({
  status: 422,
  body: {
    code,
    message: `Refused by the API: ${ADDRESS}`,
    details: { fields: [{ path: field, message: `Refused by the API: ${ADDRESS}` }] },
  },
});

const MODES = [
  {
    mode: 'self-hosted',
    base: '/default',
    from: 'this instance',
    backends: () => createBackends({ platformUrl: null, instanceSession: 'owner@example.test' }),
  },
  {
    mode: 'cloud',
    base: '/acme',
    from: 'the service',
    backends: () =>
      createBackends({
        developers: [developer],
        applications: [acme],
        platformSession: developer.email,
        instanceSession: developer.email,
      }),
  },
] as const;

// Pasted rather than typed key by key: these tests are about what the form answers.
async function fill(view: ConsoleView, field: HTMLElement, value: string) {
  await view.user.click(field);
  await view.user.paste(value);
}

function expectNothingOfTheAnswer() {
  expect(document.body.textContent).not.toContain(ADDRESS);
  expect(document.body.textContent).not.toContain('Refused by the API');
}

afterEach(() => vi.unstubAllGlobals());

// A destination the server may not connect to (#401, #393): worded by the console, under the
// field the API names.
describe.each(MODES)('a refused destination, in $mode mode', ({ base, from, backends }) => {
  async function saveEmailSettings(stub: Backends, port: string) {
    const view = await openConsole(`${base}/emails`, stub);
    await fill(view, await screen.findByLabelText('Host'), 'smtp.internal.example');
    await view.user.clear(screen.getByLabelText('Port'));
    await view.user.type(screen.getByLabelText('Port'), port);
    await fill(view, screen.getByLabelText('From address'), 'hello@example.test');
    await view.user.click(screen.getByRole('button', { name: 'Save' }));
  }

  it('says under the host that the SMTP server is not reachable', async () => {
    const stub = backends();
    stub.fail('PUT /v1/admin/email/settings', refusal('EMAIL_DESTINATION_REFUSED', 'smtpHost'));
    await saveEmailSettings(stub, '587');
    expect(
      await screen.findByText(
        'The SMTP server is refused: its address is not a public one, or its port is not one for sending email.',
      ),
    ).toBeTruthy();
    const host = screen.getByLabelText('Host');
    expect(host.getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByText(
        `This address is not reachable from ${from}: use a server with a public address.`,
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Port').getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText(/Use a port for sending email/)).toBeNull();
    expectNothingOfTheAnswer();
  });

  it('says under the port which ports send email', async () => {
    const stub = backends();
    stub.fail('PUT /v1/admin/email/settings', refusal('EMAIL_DESTINATION_REFUSED', 'smtpPort'));
    await saveEmailSettings(stub, '5432');
    expect(
      await screen.findByText('Use a port for sending email: 25, 465, 587 or 2525.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Port').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Host').getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText(/is not reachable from/)).toBeNull();
    expectNothingOfTheAnswer();
  });

  it('says under the discovery URL that the provider is not reachable', async () => {
    const stub = backends();
    stub.fail('GET /v1/admin/identity/oauth-providers', { status: 200, body: { items: [] } });
    stub.fail(
      'PUT /v1/admin/identity/oauth-providers/corp',
      refusal('OAUTH_PROVIDER_URL_REFUSED', 'discoveryUrl'),
    );
    const view = await openConsole(`${base}/identity/new-provider?type=oidc`, stub);
    const sheet = within(await screen.findByRole('dialog'));
    await fill(view, sheet.getByLabelText('Id'), 'corp');
    await fill(view, sheet.getByLabelText('Button label'), 'Corp');
    await fill(
      view,
      sheet.getByLabelText('Discovery URL'),
      'https://sso.internal.example/.well-known/openid-configuration',
    );
    await fill(view, sheet.getByLabelText('Client id'), 'client');
    await fill(view, sheet.getByLabelText('Client secret'), 'secret');
    await fill(view, sheet.getByLabelText('Returns to'), 'https://app.example.test/auth/callback');
    await view.user.click(sheet.getByRole('button', { name: 'Add provider' }));

    expect(
      await sheet.findByText(
        "This provider's address is refused: it must be a public HTTPS address, without a user name or password.",
      ),
    ).toBeTruthy();
    expect(sheet.getByLabelText('Discovery URL').getAttribute('aria-invalid')).toBe('true');
    expect(
      sheet.getByText(
        `This address is not reachable from ${from}: use a public HTTPS address, without a user name or password.`,
      ),
    ).toBeTruthy();
    expect(sheet.getByLabelText('Client id').getAttribute('aria-invalid')).toBeNull();
    expectNothingOfTheAnswer();
  });
});

const word = (messages: unknown, key: string | undefined) =>
  (key ?? '')
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      messages,
    );

describe('the words for a refused destination', () => {
  const KEYS = [
    ERROR_MESSAGES['EMAIL_DESTINATION_REFUSED'],
    ERROR_MESSAGES['OAUTH_PROVIDER_URL_REFUSED'],
    'emails.smtp.refused.smtpHost',
    'emails.smtp.refused.smtpPort',
    'identity.provider.urlRefused',
  ];
  it('exist in every language and both modes, and never hold a placeholder for an address', () => {
    for (const locale of CONSOLE_LOCALES) {
      for (const mode of ['self-hosted', 'cloud'] as const) {
        for (const key of KEYS) {
          const message = word(messagesOf(mode, locale), key);
          expect(message, `${locale} ${mode} ${key}`).toBeTypeOf('string');
          expect(message, `${locale} ${mode} ${key}`).not.toMatch(/\{\w+\}/);
        }
      }
    }
  });
});
