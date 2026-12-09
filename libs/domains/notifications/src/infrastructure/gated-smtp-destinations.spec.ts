import { OutboundGate, type Resolver } from '@pilo/outbound';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryEmailSettings, ReversibleCipher } from '../application/testing.js';
import { SendTestEmail } from '../application/send-test-email.js';
import { UpdateEmailSettings } from '../application/update-email-settings.js';
import { EmailDeliveryFailedError, EmailDestinationRefusedError } from '../domain/errors.js';
import { GatedSmtpDestinations } from './gated-smtp-destinations.js';
import { NodemailerEmailTransport } from './nodemailer-email-transport.js';

// No SMTP server and no DNS: the transport's connection options are captured instead.
const smtp = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));
vi.mock('nodemailer', () => ({ createTransport: smtp.createTransport }));

const resolveTo =
  (...addresses: string[]): Resolver =>
  async () =>
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
const unresolved: Resolver = async () => {
  throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
};
const operated = (resolver: Resolver) =>
  new GatedSmtpDestinations(new OutboundGate('public-only', resolver));
const selfHosted = (resolver: Resolver) =>
  new GatedSmtpDestinations(new OutboundGate('operator-choice', resolver));

const settingsInput = {
  smtpHost: 'smtp.example.com',
  smtpPort: 587,
  smtpSecure: false,
  smtpUsername: 'apikey',
  smtpPassword: 'p4ssword',
  fromAddress: 'hello@example.com',
  fromName: 'Example',
  defaultLocale: 'en',
};
const connection = {
  host: 'smtp.example.com',
  port: 587,
  secure: false,
  username: null,
  password: null,
};
const message = {
  from: { address: 'hello@example.com', name: null },
  to: 'team@example.com',
  subject: 'Hello',
  text: 'x',
  html: 'y',
};

function saving(destinations: GatedSmtpDestinations) {
  const settings = new InMemoryEmailSettings();
  return {
    settings,
    update: new UpdateEmailSettings(settings, new ReversibleCipher(), destinations),
  };
}

beforeEach(() => {
  smtp.sendMail.mockReset().mockResolvedValue(undefined);
  smtp.createTransport.mockReset().mockReturnValue({ sendMail: smtp.sendMail, close: vi.fn() });
});

describe('saving email settings on an operated instance', () => {
  it.each([
    '127.0.0.1',
    'localhost',
    '10.0.0.5',
    '169.254.169.254',
    '2130706433',
    '0x7f.1',
    'postgres',
    'db.internal',
    'smtp.example.com.localhost',
  ])('refuses the server %s', async (smtpHost) => {
    const { update, settings } = saving(operated(resolveTo('93.184.215.14')));
    const error = await update.execute({ ...settingsInput, smtpHost }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailDestinationRefusedError);
    expect(error).toMatchObject({ field: 'smtpHost' });
    expect(settings.state).toBeNull();
  });

  it('refuses a name that resolves to a private address, without saying which', async () => {
    const { update, settings } = saving(operated(resolveTo('93.184.215.14', '10.12.0.7')));
    const error = await update.execute(settingsInput).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailDestinationRefusedError);
    expect((error as Error).message).not.toContain('10.12.0.7');
    expect(settings.state).toBeNull();
  });

  it.each([5432, 6379, 1025, 80])('refuses port %i', async (smtpPort) => {
    const { update, settings } = saving(operated(resolveTo('93.184.215.14')));
    const error = await update.execute({ ...settingsInput, smtpPort }).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'EmailDestinationRefusedError', field: 'smtpPort' });
    expect(settings.state).toBeNull();
  });

  it('accepts a public server, and a name that does not resolve yet', async () => {
    const { update, settings } = saving(operated(resolveTo('93.184.215.14')));
    await update.execute(settingsInput);
    expect(settings.state).toMatchObject({ smtpHost: 'smtp.example.com', smtpPort: 587 });
    await saving(operated(unresolved)).update.execute({ ...settingsInput, smtpPort: 465 });
  });
});

describe('saving email settings on a self-hosted instance', () => {
  it.each([
    ['localhost', 1025],
    ['mailpit', 1025],
    ['127.0.0.1', 25],
    ['10.0.0.5', 2500],
  ])('accepts the local relay %s:%i, without resolving it', async (smtpHost, smtpPort) => {
    const resolver = vi.fn(unresolved);
    const { update, settings } = saving(selfHosted(resolver));
    await update.execute({ ...settingsInput, smtpHost, smtpPort });
    expect(settings.state).toMatchObject({ smtpHost, smtpPort });
    expect(resolver).not.toHaveBeenCalled();
  });
});

describe('NodemailerEmailTransport on an operated instance', () => {
  it('connects to the address it checked and keeps the name for TLS', async () => {
    const transport = new NodemailerEmailTransport(operated(resolveTo('93.184.215.14')));
    await transport.send(connection, message);
    expect(smtp.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: '93.184.215.14',
        port: 587,
        tls: { servername: 'smtp.example.com' },
      }),
    );
    // TLS verification is never turned off to connect by address.
    expect(JSON.stringify(smtp.createTransport.mock.calls)).not.toContain('rejectUnauthorized');
    expect(smtp.sendMail).toHaveBeenCalledTimes(1);
  });

  it('refuses a server whose name now resolves to a private address (rebinding)', async () => {
    const answers = ['93.184.215.14', '10.0.0.5'];
    const rebinding: Resolver = async () => [{ address: answers.shift() ?? '10.0.0.5', family: 4 }];
    const destinations = operated(rebinding);
    // Public when the settings were saved.
    await saving(destinations).update.execute(settingsInput);
    const error = await new NodemailerEmailTransport(destinations)
      .send(connection, message)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailDestinationRefusedError);
    expect((error as Error).message).not.toContain('10.0.0.5');
    expect(smtp.createTransport).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...connection, host: '127.0.0.1' }, 'smtpHost'],
    [{ ...connection, host: '169.254.169.254' }, 'smtpHost'],
    [{ ...connection, host: 'localhost' }, 'smtpHost'],
    [{ ...connection, port: 5432 }, 'smtpPort'],
  ])('refuses settings stored before the rule, at each connection', async (stored, field) => {
    const transport = new NodemailerEmailTransport(operated(resolveTo('127.0.0.1')));
    const error = await transport.send(stored, message).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'EmailDestinationRefusedError', field });
    expect(smtp.createTransport).not.toHaveBeenCalled();
  });

  it('reports a name that does not resolve as a delivery failure, with a code only', async () => {
    const error = await new NodemailerEmailTransport(operated(unresolved))
      .send(connection, message)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailDeliveryFailedError);
    expect(error).toMatchObject({ reason: 'ENOTFOUND' });
    expect(smtp.createTransport).not.toHaveBeenCalled();
  });

  it('refuses the test email too', async () => {
    const destinations = operated(resolveTo('10.0.0.5'));
    const settings = new InMemoryEmailSettings();
    await new UpdateEmailSettings(settings, new ReversibleCipher(), selfHosted(unresolved)).execute(
      settingsInput,
    );
    const test = new SendTestEmail(
      settings,
      new NodemailerEmailTransport(destinations),
      new ReversibleCipher(),
    );
    await expect(test.execute({ to: 'me@example.com' })).rejects.toBeInstanceOf(
      EmailDestinationRefusedError,
    );
    expect(smtp.createTransport).not.toHaveBeenCalled();
  });
});

describe('NodemailerEmailTransport on a self-hosted instance', () => {
  it('hands the server to the SMTP client as it was set', async () => {
    const resolver = vi.fn(unresolved);
    const transport = new NodemailerEmailTransport(selfHosted(resolver));
    await transport.send({ ...connection, host: 'mailpit', port: 1025 }, message);
    expect(smtp.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'mailpit', port: 1025, tls: undefined }),
    );
    expect(resolver).not.toHaveBeenCalled();
  });
});
