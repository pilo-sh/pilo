import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const github = {
  provider: 'github',
  email: 'ada@users.github.test',
  linkedAt: '2026-12-01T09:00:00.000Z',
};
const google = { provider: 'google', email: null, linkedAt: '2026-12-02T09:00:00.000Z' };
const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

afterEach(() => vi.unstubAllGlobals());

function signedIn(
  options: {
    password?: string;
    identities?: (typeof github | typeof google)[];
    providers?: string[];
  } = {},
): Backends {
  const backends = createBackends({
    developers: [
      {
        ...developer,
        password: options.password ?? developer.password,
        identities: options.identities ?? [github],
      },
    ],
    applications: [acme],
    instanceSession: developer.email,
    platformSession: developer.email,
  });
  backends.oauthProviders = options.providers ?? ['github', 'google'];
  return backends;
}

async function openSecurity(backends: Backends, query = '') {
  const view = await openConsole(`/acme/account/security${query}`, backends);
  await screen.findByText('Sign-in methods');
  return view;
}

const row = (name: string) => {
  const label = screen.getByText(name, { selector: 'span' });
  const item = label.closest('li');
  if (!item) throw new Error(`no row for ${name}`);
  return item;
};

describe('the sign-in methods in cloud Security', () => {
  it('lists each provider and the password, linked or not', async () => {
    await openSecurity(signedIn());
    expect(await screen.findByText('ada@users.github.test')).toBeTruthy();
    expect(within(row('GitHub')).getByRole('button', { name: 'Unlink GitHub' })).toBeTruthy();
    expect(within(row('Google')).getByText('Not linked')).toBeTruthy();
    expect(within(row('Google')).getByRole('button', { name: 'Link Google' })).toBeTruthy();
    expect(within(row('Password')).getByText('Set')).toBeTruthy();
  });

  it('asks the password, then sends the browser to the provider, back to this page', async () => {
    const backends = signedIn();
    const view = await openSecurity(backends);
    await view.user.click(await screen.findByRole('button', { name: 'Link Google' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Link Google?' });
    await view.user.type(within(dialog).getByLabelText('Password'), 'not it');
    await view.user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBeTruthy();

    await view.user.clear(within(dialog).getByLabelText('Password'));
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(view.left).toEqual(['https://google.example.test/authorize?state=link']),
    );
    expect(backends.callsTo('POST /account/identities/google').at(-1)?.body).toEqual({
      password: developer.password,
      returnTo: '/acme/account/security',
    });
  });

  it('links at once an account without a password, and offers to set one', async () => {
    const backends = signedIn({ password: '' });
    const view = await openSecurity(backends);
    expect(await screen.findByText('Not set yet')).toBeTruthy();
    await view.user.click(screen.getByRole('button', { name: 'Link Google' }));
    await waitFor(() => expect(view.left).toHaveLength(1));
    expect(backends.callsTo('POST /account/identities/google')[0]?.body).toEqual({
      returnTo: '/acme/account/security',
    });
    await view.user.click(within(row('Password')).getByRole('button', { name: 'Email me a link' }));
    expect(await screen.findByText(/Link sent to ada@example\.test/)).toBeTruthy();
  });

  it('unlinks a provider after the password', async () => {
    const backends = signedIn();
    const view = await openSecurity(backends);
    await view.user.click(await screen.findByRole('button', { name: 'Unlink GitHub' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Unlink GitHub?' });
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.click(within(dialog).getByRole('button', { name: 'Unlink' }));
    expect(await screen.findByText('GitHub is unlinked from your account.')).toBeTruthy();
    await waitFor(() => expect(within(row('GitHub')).getByText('Not linked')).toBeTruthy());
  });

  it('keeps the only way to sign in, and says how to add another', async () => {
    const view = await openSecurity(signedIn({ password: '' }));
    await view.user.click(await screen.findByRole('button', { name: 'Unlink GitHub' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Unlink GitHub?' });
    expect(within(dialog).queryByLabelText('Password')).toBeNull();
    await view.user.click(within(dialog).getByRole('button', { name: 'Unlink' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'This is your only way to sign in.',
    );
  });

  it('says a provider turned off since the page read the list is not available', async () => {
    const backends = signedIn();
    // The page read google as turned on; the platform turned it off since.
    backends.fail('POST /account/identities/google', {
      status: 404,
      body: { code: 'not_found', message: 'This way to sign in is not available.' },
    });
    const view = await openSecurity(backends);
    await view.user.click(await screen.findByRole('button', { name: 'Link Google' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Link Google?' });
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'This way to sign in is not available.',
    );
    expect(view.left).toEqual([]);
  });

  it('keeps a provider turned off but linked, to unlink only', async () => {
    await openSecurity(signedIn({ providers: ['google'] }));
    await screen.findByText('ada@users.github.test');
    expect(within(row('GitHub')).getByRole('button', { name: 'Unlink GitHub' })).toBeTruthy();
    expect(within(row('GitHub')).queryByRole('button', { name: 'Link GitHub' })).toBeNull();
  });

  it('says a link worked only when the list shows it, and cleans the address', async () => {
    await openSecurity(signedIn({ identities: [github, google] }), '?linked=google');
    expect(await screen.findByText('Google is linked to your account.')).toBeTruthy();
    expect(screen.getByText(/Linked on/)).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('does not take the address at its word', async () => {
    await openSecurity(signedIn(), '?linked=google');
    await screen.findByText('ada@users.github.test');
    expect(screen.queryByText('Google is linked to your account.')).toBeNull();
  });

  it('says why a link failed', async () => {
    await openSecurity(signedIn(), '?link_error=identity_taken');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'This account is already used by another developer.',
    );
  });

  it('reads a word the contract does not name as a failure', async () => {
    await openSecurity(signedIn(), '?link_error=%3Cb%3Enope');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'The link did not go through.',
    );
  });
});
