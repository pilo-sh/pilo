import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };
const codes = ['AAAAA-00001', 'AAAAA-00002', 'AAAAA-00003', 'AAAAA-00004'];

afterEach(() => vi.unstubAllGlobals());

function protectedAccount(signedIn = false, more: Record<string, unknown> = {}): Backends {
  return createBackends({
    developers: [{ ...developer, twoFactor: true, recoveryCodes: [...codes], ...more }],
    applications: [acme],
    ...(signedIn ? { instanceSession: developer.email, platformSession: developer.email } : {}),
  });
}

async function signIn(backends: Backends) {
  const view = await openConsole('/sign-in', backends);
  await view.user.type(await screen.findByLabelText('Email'), developer.email);
  await view.user.type(screen.getByLabelText('Password'), developer.password);
  await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
  await screen.findByRole('heading', { name: 'Two-factor authentication' });
  return view;
}

async function openSecurity(backends: Backends) {
  const view = await openConsole('/acme/account/security', backends);
  await screen.findByText('Authenticator app');
  return view;
}

describe('a sign-in the second factor protects', () => {
  it('asks the app code after the password, then opens the application', async () => {
    const backends = protectedAccount();
    const view = await signIn(backends);
    expect(view.path()).toBe('/sign-in/two-factor');
    // No session until the second factor.
    expect(backends.platformSession).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    await view.user.type(screen.getByLabelText('App code'), '111111');
    await view.user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('This code is not right. 4 more tries.')).toBeTruthy();

    await view.user.type(screen.getByLabelText('App code'), '246810');
    await view.user.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(view.path()).toBe('/acme/'));
    expect(backends.callsTo('POST /sign-in/two-factor').at(-1)?.body).toEqual({ code: '246810' });
  });

  it('takes a recovery code, and says when few are left', async () => {
    const backends = protectedAccount();
    const view = await signIn(backends);
    await view.user.click(screen.getByRole('button', { name: 'Use a recovery code' }));
    await view.user.type(screen.getByLabelText('Recovery code'), ' AAAAA-00002 ');
    await view.user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('You have 3 recovery codes left.')).toBeTruthy();
    expect(backends.callsTo('POST /sign-in/two-factor').at(-1)?.body).toEqual({
      recoveryCode: 'AAAAA-00002',
    });
    await view.user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(view.path()).toBe('/acme/'));
  });

  it('starts over after too many wrong codes', async () => {
    const backends = protectedAccount();
    const view = await signIn(backends);
    for (let round = 0; round < 5; round += 1) {
      await view.user.type(screen.getByLabelText('App code'), '111111');
      await view.user.click(screen.getByRole('button', { name: 'Verify' }));
      if (round < 4) await screen.findByText(/This code is not right/);
    }
    // The fifth answers invalid_code with no attempt left: the sign-in starts over.
    expect(await screen.findByText('Too many wrong codes.')).toBeTruthy();
    expect(backends.twoFactorPending).toBeNull();
    expect(view.path()).toBe('/sign-in');
  });

  it('sends back to the sign-in when no sign-in waits', async () => {
    const view = await openConsole('/sign-in/two-factor', protectedAccount());
    expect(await screen.findByText('The sign-in expired.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in');
  });

  it('asks the second factor after a password reset', async () => {
    const backends = protectedAccount();
    backends.resetLinks.set('reset-1', 'dev_1');
    const view = await openConsole('/sign-in/reset#reset-1', backends);
    await view.user.type(await screen.findByLabelText('New password'), 'a brand new secret');
    await view.user.click(screen.getByRole('button', { name: 'Save and sign in' }));
    await waitFor(() => expect(view.loaded).toEqual(['/sign-in/two-factor']));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(backends.developers[0]?.password).toBe('a brand new secret');
    expect(backends.platformSession).toBeNull();
  });
});

describe('the second factor in cloud Security', () => {
  it('turns it on: password, QR code and key, first code, then the recovery codes once', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      instanceSession: developer.email,
      platformSession: developer.email,
    });
    const view = await openSecurity(backends);
    await view.user.click(screen.getByRole('button', { name: 'Turn on' }));
    let dialog = await screen.findByRole('dialog', { name: 'Turn on two-factor authentication' });
    await view.user.type(within(dialog).getByLabelText('Password'), 'not it');
    await view.user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    expect(await within(dialog).findByText('Incorrect password.')).toBeTruthy();

    await view.user.clear(within(dialog).getByLabelText('Password'));
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    const qr = await within(dialog).findByRole('img', { name: /QR code/ });
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
    expect(within(dialog).getByText('JBSWY3DPEHPK3PXP')).toBeTruthy();
    expect(
      within(dialog)
        .getByRole('link', { name: 'Open in the authenticator app' })
        .getAttribute('href'),
    ).toMatch(/^otpauth:\/\/totp\//);

    await view.user.type(within(dialog).getByLabelText('App code'), '111111');
    await view.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    expect(await within(dialog).findByText('This code is not right. 4 more tries.')).toBeTruthy();
    await view.user.type(within(dialog).getByLabelText('App code'), '246810');
    await view.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));

    dialog = await screen.findByRole('dialog', { name: 'Two-factor is on' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(10);
    expect(within(dialog).getByText('R1AAA-00000')).toBeTruthy();
    await view.user.click(within(dialog).getByRole('button', { name: 'I have saved my codes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('On')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New recovery codes' })).toBeTruthy();
  });

  it('makes new recovery codes after the password', async () => {
    const view = await openSecurity(protectedAccount(true));
    await view.user.click(screen.getByRole('button', { name: 'New recovery codes' }));
    const dialog = await screen.findByRole('dialog', { name: 'New recovery codes' });
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.click(within(dialog).getByRole('button', { name: 'Make new codes' }));
    const codesDialog = await screen.findByRole('dialog', { name: 'Your new recovery codes' });
    expect(within(codesDialog).getByText('R2AAA-00009')).toBeTruthy();
  });

  it('turns it off with the password and a recovery code', async () => {
    const backends = protectedAccount(true);
    const view = await openSecurity(backends);
    await view.user.click(screen.getByRole('button', { name: 'Turn off' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Turn off two-factor authentication?',
    });
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.click(within(dialog).getByRole('button', { name: 'Use a recovery code' }));
    await view.user.type(within(dialog).getByLabelText('Recovery code'), 'AAAAA-00004');
    await view.user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    expect(
      await screen.findByText('Two-factor is off. Your other sessions were ended.'),
    ).toBeTruthy();
    expect(screen.getByText('Off')).toBeTruthy();
    expect(backends.developers[0]?.twoFactor).toBe(false);
    expect(backends.callsTo('POST /account/two-factor/disable').at(-1)?.body).toEqual({
      password: developer.password,
      recoveryCode: 'AAAAA-00004',
    });
  });

  it('asks an account without a password to set one first', async () => {
    await openSecurity(
      createBackends({
        developers: [{ ...developer, password: '', identities: [] }],
        applications: [acme],
        instanceSession: developer.email,
        platformSession: developer.email,
      }),
    );
    expect(await screen.findByText(/Set a password first/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull();
  });
});
