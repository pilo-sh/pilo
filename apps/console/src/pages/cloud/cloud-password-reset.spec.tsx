import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

afterEach(() => vi.unstubAllGlobals());

function signedOut(): Backends {
  return createBackends({ developers: [developer], applications: [acme] });
}

// The link the platform emailed: its token after the `#`.
function emailedLink(backends: Backends): string {
  const token = [...backends.resetLinks.keys()][0];
  if (!token) throw new Error('no link was emailed');
  return `/sign-in/reset#${token}`;
}

describe('a forgotten password in cloud mode', () => {
  it('sends a link from the sign-in page, saying the same whoever the address is', async () => {
    const backends = signedOut();
    const view = await openConsole('/sign-in', backends);
    await view.user.click(await screen.findByRole('link', { name: 'Forgot password?' }));
    await waitFor(() => expect(view.path()).toBe('/sign-in/forgot'));
    // The page loads on its first visit: the sign-in's own Email field is gone by then.
    await screen.findByRole('heading', { name: 'Forgot password' });
    await view.user.type(screen.getByLabelText('Email'), developer.email);
    await view.user.click(screen.getByRole('button', { name: 'Send the link' }));
    expect(
      await screen.findByText(
        `If an account exists for ${developer.email}, a link was just sent there. It is valid for a short time only.`,
      ),
    ).toBeTruthy();
    expect(backends.resetLinks.size).toBe(1);
  });

  it('says nothing more for an address no account has', async () => {
    const backends = signedOut();
    const view = await openConsole('/sign-in/forgot', backends);
    await view.user.type(await screen.findByLabelText('Email'), 'nobody@example.test');
    await view.user.click(screen.getByRole('button', { name: 'Send the link' }));
    expect(await screen.findByText(/If an account exists for nobody@example\.test/)).toBeTruthy();
    expect(backends.resetLinks.size).toBe(0);
  });

  it('says the service is unavailable while the platform cannot send links', async () => {
    const backends = signedOut();
    backends.fail('POST /password-reset', {
      status: 502,
      body: { code: 'unavailable', message: '' },
    });
    const view = await openConsole('/sign-in/forgot', backends);
    await view.user.type(await screen.findByLabelText('Email'), developer.email);
    await view.user.click(screen.getByRole('button', { name: 'Send the link' }));
    expect((await screen.findByRole('alert')).textContent).toContain('The service is unavailable.');
  });

  it('sets the new password from the emailed link, then opens the console', async () => {
    const backends = signedOut();
    backends.resetLinks.set('reset-1', 'dev_1');
    const view = await openConsole(emailedLink(backends), backends);
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeTruthy();
    expect(screen.getByText(/For the account ada@example\.test/)).toBeTruthy();
    // The token leaves the address at once.
    expect(window.location.hash).toBe('');

    await view.user.type(screen.getByLabelText('New password'), 'short');
    await view.user.click(screen.getByRole('button', { name: 'Save and sign in' }));
    expect(await screen.findByRole('alert')).toBeTruthy();

    await view.user.clear(screen.getByLabelText('New password'));
    await view.user.type(screen.getByLabelText('New password'), 'a brand new secret');
    await view.user.click(screen.getByRole('button', { name: 'Save and sign in' }));
    await waitFor(() => expect(view.loaded).toEqual(['/']));
    expect(backends.developers[0]?.password).toBe('a brand new secret');
    expect(backends.platformSession?.email).toBe(developer.email);
    expect(backends.callsTo('POST /password-reset/complete').at(-1)?.body).toEqual({
      token: 'reset-1',
      newPassword: 'a brand new secret',
    });
  });

  it('says a used or unknown link is no longer valid, and offers a new one', async () => {
    const view = await openConsole('/sign-in/reset#reset-9', signedOut());
    expect(
      await screen.findByRole('heading', { name: 'This link is no longer valid' }),
    ).toBeTruthy();
    await view.user.click(screen.getByRole('link', { name: 'Ask for a new link' }));
    await waitFor(() => expect(view.path()).toBe('/sign-in/forgot'));
  });

  it('opens the link for a developer already signed in', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      instanceSession: developer.email,
      platformSession: developer.email,
    });
    backends.resetLinks.set('reset-1', 'dev_1');
    await openConsole('/sign-in/reset#reset-1', backends);
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeTruthy();
  });

  it('emails a link to set a password to an account without one', async () => {
    const backends = createBackends({
      developers: [{ ...developer, password: '' }],
      applications: [acme],
      instanceSession: developer.email,
      platformSession: developer.email,
    });
    const view = await openConsole('/acme/account/security', backends);
    await view.user.type(await screen.findByLabelText('Current password'), 'anything');
    await view.user.type(screen.getByLabelText('New password'), 'a brand new secret');
    await view.user.click(screen.getByRole('button', { name: 'Change password' }));
    await view.user.click(await screen.findByRole('button', { name: 'Email me a link' }));
    expect(
      await screen.findByText(
        `Link sent to ${developer.email}. It is valid for a short time only.`,
      ),
    ).toBeTruthy();
    expect(backends.resetLinks.size).toBe(1);
  });
});
