import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends, exchangedToken } from '@/testing/backends';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

afterEach(() => vi.unstubAllGlobals());

// The one-time token goes from the platform's answer to the instance's exchange, and nowhere else.
function expectTokenKeptNowhere(token: string | undefined) {
  expect(token).toBeTruthy();
  expect(window.location.href).not.toContain(String(token));
  expect(JSON.stringify({ ...localStorage })).not.toContain(String(token));
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(String(token));
}

describe('the console in cloud mode, on opening', () => {
  it('signs in a developer the platform already knows, without a form', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      platformSession: developer.email,
    });
    const view = await openConsole('/', backends);
    await waitFor(() => expect(view.path()).toBe('/acme/'));
    await screen.findByRole('button', { name: 'Account menu of Ada' });
    expect(backends.calls.map((call) => `${call.method} ${call.url}`).slice(0, 5)).toEqual([
      'GET /v1/admin/console',
      'GET /v1/admin/session',
      'GET https://platform.example.test/v1/session',
      'POST https://platform.example.test/v1/console-session',
      'POST /v1/admin/session/exchange',
    ]);
    const token = exchangedToken(backends);
    expect(token).toMatch(/^one-time-/);
    expectTokenKeptNowhere(token);
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('opens the application the address names', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme, { slug: 'second', name: 'Second' }],
      platformSession: developer.email,
    });
    const view = await openConsole('/second/products', backends);
    await waitFor(() => expect(view.path()).toBe('/second/products'));
  });

  // #397: the same rule when the platform's session signs the developer in without a form.
  it.each([
    ['/second/products', '/second/products'],
    ['/products', '/acme/products'],
    // The developer's own account, under an application they administer (#402).
    ['/second/account', '/second/account'],
    ['/somebody-else/account', '/acme/'],
    ['/sign-in/operator', '/acme/'],
    ['/second/sign-in/operator', '/acme/'],
    ['/account/password', '/acme/'],
    ['/somebody-else/products', '/acme/'],
    ['https://evil.example/products', '/acme/'],
    ['//evil.example/products', '/acme/'],
    ['/\\evil.example/products', '/acme/'],
  ])('at a sign-in address whose next is %j, opens %s', async (next, lands) => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme, { slug: 'second', name: 'Second' }],
      platformSession: developer.email,
    });
    const view = await openConsole(`/sign-in?next=${encodeURIComponent(next)}`, backends);
    await waitFor(() => expect(view.path()).toBe(lands));
    await screen.findByRole('button', { name: 'Account menu of Ada' });
    expect(screen.queryByText('Page not found')).toBeNull();
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('shows the sign-in to a visitor the platform does not know', async () => {
    const backends = createBackends({ developers: [developer], applications: [acme] });
    const view = await openConsole('/acme/products', backends);
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in');
    expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe(
      '/console/sign-up',
    );
    expect(backends.callsTo('POST /console-session')).toEqual([]);
  });

  it('sends a developer without an application to create one', async () => {
    const backends = createBackends({ developers: [developer], platformSession: developer.email });
    const view = await openConsole('/', backends);
    expect(await screen.findByText('Create an application')).toBeTruthy();
    expect(view.path()).toBe('/new');
    expect(screen.getByText('Signed in as ada@example.test.')).toBeTruthy();
    expect(backends.callsTo('POST /v1/admin/session/exchange')).toEqual([]);
  });

  it('shows the sign-in when the platform is out of reach', async () => {
    const backends = createBackends({ developers: [developer], platformSession: developer.email });
    backends.fail('GET /session', 'network');
    const view = await openConsole('/', backends);
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in');
  });

  it('does not ask the platform when the instance has a session', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      instanceSession: developer.email,
    });
    const view = await openConsole('/', backends);
    await waitFor(() => expect(view.path()).toBe('/acme/'));
    await screen.findByRole('button', { name: 'Account menu of Ada' });
    expect(backends.calls.some((call) => call.url.startsWith('https://'))).toBe(false);
  });
});

describe('the console in cloud mode, signed in', () => {
  it('offers a developer a new application beside theirs, and opens /new', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      platformSession: developer.email,
    });
    const view = await openConsole('/', backends);
    // Shown with a single application too: it is where a second one is created.
    await view.user.click(await screen.findByRole('button', { name: 'Switch application · Acme' }));
    await view.user.click(await screen.findByRole('menuitem', { name: 'New application' }));
    expect(view.loaded).toEqual(['/new']);
    view.close();

    const again = await openConsole('/new', backends);
    expect(await screen.findByText('Create an application')).toBeTruthy();
    expect(again.path()).toBe('/new');
    expect(screen.getByText('Signed in as ada@example.test.')).toBeTruthy();
    await again.user.click(screen.getByRole('button', { name: 'Back to the console' }));
    expect(again.loaded).toEqual(['/']);
  });

  it('creates a second application and opens it', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      platformSession: developer.email,
      instanceSession: developer.email,
    });
    const view = await openConsole('/new', backends);
    await view.user.type(await screen.findByLabelText('Name'), 'Second App');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    await waitFor(() => expect(view.loaded).toEqual(['/second-app/']));
    view.close();

    const again = await openConsole('/second-app/', backends);
    await again.user.click(
      await screen.findByRole('button', { name: 'Switch application · Second App' }),
    );
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Acme')).toBeTruthy();
    expect(again.path()).toBe('/second-app/');
  });

  it('sends a developer whose platform session has ended back from /new to the console', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      instanceSession: developer.email,
    });
    const view = await openConsole('/new', backends);
    await waitFor(() => expect(view.loaded).toEqual(['/']));
    expect(backends.callsTo('POST /applications')).toEqual([]);
  });

  it('signs out of the instance, then of the platform, and shows the sign-in', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      platformSession: developer.email,
    });
    const view = await openConsole('/', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Account menu of Ada' }));
    await view.user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in');
    const order = backends.calls.map((call) => `${call.method} ${call.url}`);
    const instance = order.indexOf('DELETE /v1/admin/session');
    const platform = order.indexOf('POST https://platform.example.test/v1/sign-out');
    expect(instance).toBeGreaterThan(-1);
    expect(platform).toBeGreaterThan(instance);
    expect(backends.instanceSession).toBeNull();
    expect(backends.platformSession).toBeNull();
    // Signed out for good: opening the console again asks to sign in.
    view.close();
    await openConsole('/', backends);
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
  });

  it('shows the sign-in when the session ended elsewhere', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [acme],
      platformSession: developer.email,
    });
    const view = await openConsole('/', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Account menu of Ada' }));
    backends.fail('DELETE /v1/admin/session', {
      status: 401,
      body: { code: 'UNAUTHENTICATED', message: 'No session' },
    });
    await view.user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
  });
});
