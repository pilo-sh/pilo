import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';
import type { ConsoleView } from '@/testing/console.types';

// The owner signed in to their self-hosted instance.
const signedIn = () => createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });

const origin = window.location.origin;

async function signIn(view: ConsoleView) {
  await view.user.type(await screen.findByLabelText('Email'), 'owner@example.test');
  await view.user.type(screen.getByLabelText('Password'), 'owner pass');
  await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
}

afterEach(() => vi.unstubAllGlobals());

// Without CONSOLE_PLATFORM_URL nothing changes for an instance: its admins sign in with their
// email and password, and none of the cloud pages exists.
describe('the console of a self-hosted instance', () => {
  it('signs an admin in with the admin form and opens the application', async () => {
    const backends = createBackends({ platformUrl: null });
    const view = await openConsole('/', backends);
    expect(await screen.findByText('Use your admin account on this instance.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in');
    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull();

    await view.user.type(screen.getByLabelText('Email'), 'owner@example.test');
    await view.user.type(screen.getByLabelText('Password'), 'wrong');
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Email or password is incorrect.',
    );

    await view.user.clear(screen.getByLabelText('Password'));
    await view.user.type(screen.getByLabelText('Password'), 'owner pass');
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(view.path()).toBe('/default/'));
    // One application, and no platform: no application menu, nothing to create.
    await screen.findByRole('button', { name: 'Account menu of Olive Owner' });
    expect(screen.queryByRole('button', { name: /Switch application/ })).toBeNull();
    // Every call stayed on the instance's own origin.
    expect(backends.calls.every((call) => call.url.startsWith('/'))).toBe(true);
  });

  it('goes back to the page the visitor asked for', async () => {
    const view = await openConsole('/default/products', createBackends({ platformUrl: null }));
    await view.user.type(await screen.findByLabelText('Email'), 'owner@example.test');
    await view.user.type(screen.getByLabelText('Password'), 'owner pass');
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(view.path()).toBe('/default/products'));
  });

  // #397: the page to return to is one of this console's pages, or it is not kept.
  it('keeps no page to return to when the address names none', async () => {
    const view = await openConsole('/sign-in/operator', createBackends({ platformUrl: null }));
    await screen.findByLabelText('Email');
    expect(view.path()).toBe('/sign-in');
    expect(window.location.search).toBe('');
    await signIn(view);
    await waitFor(() => expect(view.path()).toBe('/default/'));
    await screen.findByRole('button', { name: 'Account menu of Olive Owner' });
    expect(screen.queryByText('Page not found')).toBeNull();
  });

  it.each([
    '/sign-in/operator',
    '/nowhere',
    '/sign-up',
    '/somebody-else/products',
    'https://evil.example/products',
    '//evil.example/products',
    '/\\evil.example/products',
    '\\\\evil.example/products',
    '/\t/evil.example/products',
    'javascript:alert(1)',
  ])('opens its default page after sign-in when next is %j', async (next) => {
    const backends = createBackends({ platformUrl: null });
    const view = await openConsole(`/sign-in?next=${encodeURIComponent(next)}`, backends);
    await signIn(view);
    await waitFor(() => expect(view.path()).toBe('/default/'));
    await screen.findByRole('button', { name: 'Account menu of Olive Owner' });
    expect(screen.queryByText('Page not found')).toBeNull();
    expect(window.location.origin).toBe(origin);
    expect(window.location.search).toBe('');
  });

  it('follows a next that names one of its pages', async () => {
    const view = await openConsole(
      `/sign-in?next=${encodeURIComponent('/account/password')}`,
      createBackends({ platformUrl: null }),
    );
    await signIn(view);
    await waitFor(() => expect(view.path()).toBe('/default/account/password'));
    expect(await screen.findByText('Change your password')).toBeTruthy();
  });

  it('signed in, leaves the address of its sign-in for the overview, whatever its next', async () => {
    for (const path of ['/default/sign-in', '/default/sign-in?next=%2F%2Fevil.example']) {
      // oxlint-disable-next-line no-await-in-loop
      const view = await openConsole(path, signedIn());
      // oxlint-disable-next-line no-await-in-loop
      await waitFor(() => expect(view.path(), path).toBe('/default'));
      expect(window.location.search, path).toBe('');
      expect(screen.queryByLabelText('Password'), path).toBeNull();
      view.close();
    }
  });

  it('has no cloud page: signed out, their addresses lead to the admin sign-in', async () => {
    for (const path of ['/sign-up', '/sign-up/verify', '/new']) {
      const backends = createBackends({ platformUrl: null });
      const view = await openConsole(path, backends);
      expect(
        await screen.findByText('Use your admin account on this instance.'),
        path,
      ).toBeTruthy();
      expect(view.path(), path).toBe('/sign-in');
      expect(screen.queryByText('Create your account'), path).toBeNull();
      expect(screen.queryByText('Create an application'), path).toBeNull();
      view.close();
    }
  });

  it('has no cloud page: signed in, their addresses are not found', async () => {
    for (const path of ['/sign-up', '/sign-up/verify', '/new']) {
      const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
      const view = await openConsole(path, backends);
      expect(await screen.findByText('Page not found'), path).toBeTruthy();
      expect(view.path(), path).toBe(`/default${path}`);
      view.close();
    }
  });

  it('stays self-hosted when its settings cannot be read', async () => {
    const backends = createBackends();
    backends.fail('GET /v1/admin/console', { status: 500 });
    await openConsole('/sign-in', backends);
    expect(await screen.findByText('Use your admin account on this instance.')).toBeTruthy();
    expect(backends.calls.every((call) => call.url.startsWith('/'))).toBe(true);
  });
});

// What is about the instance as a whole stays where its admins manage it (ADR-022 § 8, #387).
describe('the console of a self-hosted instance shows the instance', () => {
  it('opens an overview with the health of the instance', async () => {
    const backends = signedIn();
    const view = await openConsole('/', backends);
    expect(await screen.findByText('Get your instance ready')).toBeTruthy();
    expect(view.path()).toBe('/default/');
    expect(screen.getByText('The state of this instance, as its API reports it.')).toBeTruthy();
    expect(screen.getByText('Your app calls this instance with it.')).toBeTruthy();
    const health = screen.getByRole('heading', { name: 'Instance status' }).parentElement!;
    expect(within(health).getByText('API')).toBeTruthy();
    expect(within(health).getByText('Database')).toBeTruthy();
    await waitFor(() => expect(within(health).getAllByText('Operational')).toHaveLength(2));
    expect(backends.callsTo('GET /health/live')).toHaveLength(1);
    expect(backends.callsTo('GET /health/ready')).toHaveLength(1);
  });

  it('says so when the database cannot be reached', async () => {
    const backends = signedIn();
    backends.fail('GET /health/ready', { status: 503 });
    await openConsole('/', backends);
    const health = (await screen.findByRole('heading', { name: 'Instance status' })).parentElement!;
    expect(await within(health).findByText('Unreachable')).toBeTruthy();
    expect(within(health).getByText('Operational')).toBeTruthy();
  });

  it('asks whether the first run is due, and opens it', async () => {
    const backends = createBackends({ platformUrl: null });
    backends.fail('GET /v1/admin/setup', { status: 200, body: { required: true } });
    const view = await openConsole('/', backends);
    expect(await screen.findByText('Create the owner account')).toBeTruthy();
    expect(view.path()).toBe('/setup');
  });

  it('lets an owner add and manage admins', async () => {
    const view = await openConsole('/default/admins', signedIn());
    expect(
      await screen.findByText(
        'The people who sign in to this console. Owners add them, change their role or remove them.',
      ),
    ).toBeTruthy();
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('link', { name: 'Manage Olive Owner' })).toBeTruthy();
    await view.user.click(screen.getByRole('link', { name: 'Add an admin' }));
    expect(await screen.findByLabelText('Initial password')).toBeTruthy();
    expect(view.path()).toBe('/default/admins/new');
  });

  it('names the instance in its settings menu, with the password page', async () => {
    const view = await openConsole('/default/admins', signedIn());
    const menu = await screen.findByRole('navigation', { name: 'Settings' });
    expect(within(menu).getByText('Instance')).toBeTruthy();
    expect(within(menu).getByText('Your account')).toBeTruthy();
    // The platform's pages are not there: no application settings, no profile, no security.
    for (const name of ['General', 'Profile', 'Security']) {
      expect(within(menu).queryByRole('link', { name })).toBeNull();
    }
    await view.user.click(within(menu).getByRole('link', { name: 'Password' }));
    expect(await screen.findByText('Change your password')).toBeTruthy();
    expect(view.path()).toBe('/default/account/password');
    expect(screen.getByLabelText('Current password')).toBeTruthy();
  });

  it('offers to let webhooks reach private addresses', async () => {
    await openConsole('/default/webhooks', signedIn());
    expect(await screen.findByText('Allow private addresses')).toBeTruthy();
    expect(screen.getByRole('switch')).toBeTruthy();
  });
});
