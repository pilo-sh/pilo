import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

afterEach(() => vi.unstubAllGlobals());

function withProviders(
  providers: string[],
  options: Parameters<typeof createBackends>[0] = {},
): Backends {
  const backends = createBackends({ developers: [developer], applications: [acme], ...options });
  backends.oauthProviders = providers;
  return backends;
}

describe('signing in with GitHub or Google in cloud mode', () => {
  it('offers no provider the platform does not name', async () => {
    const backends = withProviders([]);
    await openConsole('/sign-in', backends);
    await screen.findByRole('button', { name: 'Sign in' });
    await waitFor(() => expect(backends.callsTo('GET /oauth/providers')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: /Continue with/ })).toBeNull();
  });

  it('sends the browser to the provider from the sign-in and the sign-up', async () => {
    const backends = withProviders(['github', 'google']);
    const view = await openConsole('/sign-up', backends);
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeTruthy();
    const view2 = await openConsole('/sign-in', backends);
    view.close();
    await view2.user.click(await screen.findByRole('button', { name: 'Continue with GitHub' }));
    await waitFor(() =>
      expect(view2.left).toEqual(['https://github.example.test/authorize?state=stub']),
    );
    expect(screen.getByText('or')).toBeTruthy();
  });

  it('opens an application once the platform returned with a session', async () => {
    const view = await openConsole(
      '/sign-in/callback',
      withProviders(['github'], { platformSession: developer.email }),
    );
    await waitFor(() => expect(view.path()).toBe('/acme/'));
  });

  it('leads a developer without an application to create one', async () => {
    const backends = withProviders(['github'], { platformSession: developer.email });
    backends.applications.splice(1);
    const view = await openConsole('/sign-in/callback', backends);
    await waitFor(() => expect(view.path()).toBe('/new'));
  });

  it('says why the provider sign-in failed, and keeps no trace in the address', async () => {
    const view = await openConsole(
      '/sign-in/callback?error=email_taken',
      withProviders(['github']),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'An account exists with this address, but it was never confirmed.',
    );
    expect(view.path()).toBe('/sign-in');
    expect(window.location.search).toBe('');
  });

  it('says a provider turned off since the list was read is not available', async () => {
    const backends = withProviders(['github']);
    backends.fail('POST /oauth/github/start', {
      status: 404,
      body: { code: 'not_found', message: 'This way to sign in is not available.' },
    });
    const view = await openConsole('/sign-in', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Continue with GitHub' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'This way to sign in is not available.',
    );
    expect(view.left).toEqual([]);
  });

  it('reads a word the contract does not name (closed included) as a failure', async () => {
    await openConsole('/sign-in/callback?error=closed', withProviders([]));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'The sign-in did not go through.',
    );
  });

  it('reads an unknown reason as a failure', async () => {
    await openConsole('/sign-in/callback?error=%3Cscript%3E', withProviders([]));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'The sign-in did not go through.',
    );
  });

  it('says a cancel plainly, not as an error', async () => {
    await openConsole('/sign-in/callback?error=cancelled', withProviders([]));
    const said = await screen.findByText('Sign-in cancelled.');
    expect(said.closest('[role="status"]')).toBeTruthy();
    expect(said.closest('[role="alert"]')).toBeNull();
  });

  it('says it did not work when the platform returned without a session', async () => {
    const view = await openConsole('/sign-in/callback', withProviders([]));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'The sign-in did not go through.',
    );
    expect(view.path()).toBe('/sign-in');
  });
});
