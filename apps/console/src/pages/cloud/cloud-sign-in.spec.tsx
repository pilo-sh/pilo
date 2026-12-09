import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends, exchangedToken } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

afterEach(() => vi.unstubAllGlobals());

async function openSignIn(backends: Backends, password = developer.password) {
  const view = await openConsole('/sign-in', backends);
  await view.user.type(await screen.findByLabelText('Email'), developer.email);
  await view.user.type(screen.getByLabelText('Password'), password);
  await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
  return view;
}

describe('the cloud sign-in page', () => {
  it('signs the developer in to the platform, then to the instance, and opens an application', async () => {
    const backends = createBackends({ developers: [developer], applications: [acme] });
    const view = await openSignIn(backends);
    await waitFor(() => expect(view.path()).toBe('/acme/'));
    await screen.findByRole('button', { name: 'Account menu of Ada' });
    expect(backends.callsTo('POST /sign-in')[0]?.body).toEqual(developer);
    // The password went to the platform and nowhere else.
    const others = backends.calls.filter((call) => !call.url.endsWith('/v1/sign-in'));
    expect(JSON.stringify(others)).not.toContain(developer.password);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(
      developer.password,
    );
    const token = exchangedToken(backends) ?? '';
    expect(token).toMatch(/^one-time-/);
    expect(window.location.href).not.toContain(token);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(token);
  });

  it('goes back to the page the visitor asked for', async () => {
    const backends = createBackends({ developers: [developer], applications: [acme] });
    const view = await openConsole('/acme/products', backends);
    await view.user.type(await screen.findByLabelText('Email'), developer.email);
    await view.user.type(screen.getByLabelText('Password'), developer.password);
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(view.path()).toBe('/acme/products'));
  });

  it('sends a developer without an application to create one', async () => {
    const backends = createBackends({ developers: [developer] });
    const view = await openSignIn(backends);
    expect(await screen.findByText('Create an application')).toBeTruthy();
    expect(view.path()).toBe('/new');
    expect(backends.callsTo('POST /v1/admin/session/exchange')).toEqual([]);
  });

  it('marks the password on wrong credentials', async () => {
    const backends = createBackends({ developers: [developer], applications: [acme] });
    const view = await openSignIn(backends, 'wrong password');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Email or password is incorrect.');
    expect(screen.getByLabelText('Password').getAttribute('aria-invalid')).toBe('true');
    expect(view.path()).toBe('/sign-in');
    expect(backends.callsTo('POST /console-session')).toEqual([]);
  });

  it('says a blocked account is blocked', async () => {
    const backends = createBackends({ developers: [{ ...developer, blocked: true }] });
    await openSignIn(backends);
    expect((await screen.findByRole('alert')).textContent).toContain('This account is blocked.');
  });

  it('counts down the wait of a limit, then lets the visitor try again', async () => {
    const backends = createBackends({ developers: [developer], applications: [acme] });
    backends.fail(
      'POST /sign-in',
      {
        status: 429,
        body: { code: 'too_many_requests', message: 'Slow down' },
        headers: { 'retry-after': '2' },
      },
      1,
    );
    const view = await openSignIn(backends);
    const waiting = await screen.findByRole('button', { name: 'Try again in 2 s' });
    expect(waiting).toHaveProperty('disabled', true);
    expect(screen.getByRole('alert').textContent).toContain('Too many attempts.');
    expect(screen.getByRole('alert').textContent).toContain('Wait 2 seconds, then try again.');
    await screen.findByRole('button', { name: 'Try again in 1 s' });
    const ready = await screen.findByRole('button', { name: 'Sign in' });
    expect(ready).toHaveProperty('disabled', false);
    expect(screen.queryByText(/Wait \d+ second/)).toBeNull();
    await view.user.click(ready);
    await waitFor(() => expect(view.path()).toBe('/acme/'));
  });

  it('words a wait of a minute or more in minutes', async () => {
    const backends = createBackends({ developers: [developer] });
    backends.fail('POST /sign-in', {
      status: 429,
      body: { code: 'too_many_requests', message: 'Slow down' },
      headers: { 'retry-after': '840' },
    });
    await openSignIn(backends);
    expect(await screen.findByRole('button', { name: 'Try again in 14 min' })).toBeTruthy();
  });

  it('says to wait when a limit gives no time', async () => {
    const backends = createBackends({ developers: [developer] });
    backends.fail('POST /sign-in', {
      status: 429,
      body: { code: 'too_many_requests', message: 'Slow down' },
    });
    await openSignIn(backends);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Wait a moment, then try again.',
    );
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveProperty('disabled', false);
  });

  it('says the service is unavailable on a network failure, a 5xx or an unknown code', async () => {
    for (const failure of [
      'network',
      { status: 502 },
      { status: 400, body: { code: 'something_new', message: 'Never shown' } },
    ] as const) {
      const backends = createBackends({ developers: [developer] });
      backends.fail('POST /sign-in', failure);
      const view = await openSignIn(backends);
      const alert = await screen.findByRole('alert');
      expect(alert.textContent, JSON.stringify(failure)).toContain('The service is unavailable.');
      expect(alert.textContent).not.toContain('Never shown');
      view.close();
    }
  });

  it('says so when the platform signs in but the instance cannot be opened', async () => {
    const backends = createBackends({ developers: [developer], applications: [acme] });
    backends.fail('POST /console-session', 'network', 1);
    const view = await openSignIn(backends);
    expect((await screen.findByRole('alert')).textContent).toContain('The service is unavailable.');
    expect(view.path()).toBe('/sign-in');
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(view.path()).toBe('/acme/'));
  });
});
