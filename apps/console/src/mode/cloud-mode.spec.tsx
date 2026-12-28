import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

// A developer signed in to their application, on an operated instance.
const signedIn = () =>
  createBackends({
    developers: [developer],
    applications: [acme],
    platformSession: developer.email,
    instanceSession: developer.email,
  });

// Every call the console made to a route about the instance as a whole.
const INSTANCE_LEVEL_CALLS =
  /^(GET \/health\/|(GET|POST) \/v1\/admin\/setup$|POST \/v1\/admin\/session$|PUT \/v1\/admin\/session\/password$|(POST|PATCH|DELETE) \/v1\/admin\/admins|PUT \/v1\/admin\/webhooks\/settings$)/;
const instanceLevelCalls = (backends: ReturnType<typeof createBackends>) =>
  backends.calls
    .map((call) => `${call.method} ${call.url.split('?')[0]}`)
    .filter((route) => INSTANCE_LEVEL_CALLS.test(route));

afterEach(() => vi.unstubAllGlobals());

// In cloud mode a developer manages an application, never the instance (ADR-022 § 8, #387).
describe('the console in cloud mode shows nothing of the instance', () => {
  it('opens an overview of the application, without the health of the instance', async () => {
    const backends = signedIn();
    const view = await openConsole('/', backends);
    expect(await screen.findByText('Get your application ready')).toBeTruthy();
    expect(view.path()).toBe('/acme/');
    expect(screen.getByText('This application at a glance, as its API reports it.')).toBeTruthy();
    // The steps that set an application up are all there.
    for (const step of [
      'Send emails',
      'Choose how people sign in',
      'Create your first product',
      'Connect payments',
      'Create a key for your backend',
    ]) {
      expect(screen.getAllByText(step).length, step).toBeGreaterThan(0);
    }
    expect(screen.getByText('Your app calls the API with it.')).toBeTruthy();
    // No health of the API or the database, and nothing that names the instance.
    expect(screen.queryByRole('heading', { name: 'Instance status' })).toBeNull();
    expect(screen.queryByText('Database')).toBeNull();
    expect(screen.queryByText('Operational')).toBeNull();
    expect(document.body.textContent).not.toMatch(/instance/i);
    expect(instanceLevelCalls(backends)).toEqual([]);
  });

  it('has no instance-level page: signed in, their addresses are not found', async () => {
    for (const path of [
      '/acme/sign-in/operator',
      '/acme/setup',
      '/acme/admins/new',
      '/acme/admins/adm_dev_1',
      '/acme/account/password',
    ]) {
      const backends = signedIn();
      const view = await openConsole(path, backends);
      expect(await screen.findByText('Page not found'), path).toBeTruthy();
      expect(view.path(), path).toBe(path);
      expect(screen.queryByLabelText('Password'), path).toBeNull();
      expect(screen.queryByLabelText('Current password'), path).toBeNull();
      expect(screen.queryByLabelText('Initial password'), path).toBeNull();
      expect(instanceLevelCalls(backends), path).toEqual([]);
      view.close();
    }
  });

  it('has no instance-level page: signed out, their addresses lead to the developer sign-in', async () => {
    for (const path of ['/sign-in/operator', '/setup', '/acme/admins/new', '/account/password']) {
      const backends = createBackends({ developers: [developer], applications: [acme] });
      const view = await openConsole(path, backends);
      expect(await screen.findByText('Use your developer account.'), path).toBeTruthy();
      expect(view.path(), path).toBe('/sign-in');
      // Never the admins' form, the first run, or a question about it to the instance.
      expect(screen.queryByText('Use your admin account on this instance.'), path).toBeNull();
      expect(screen.queryByText('Create the owner account'), path).toBeNull();
      expect(instanceLevelCalls(backends), path).toEqual([]);
      view.close();
    }
  });

  it('sends a password to the platform only, whatever the address', async () => {
    const backends = createBackends({ developers: [developer], applications: [acme] });
    const view = await openConsole('/sign-in/operator', backends);
    await view.user.type(await screen.findByLabelText('Email'), developer.email);
    await view.user.type(screen.getByLabelText('Password'), developer.password);
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('button', { name: 'Account menu of Ada' });
    expect(backends.callsTo('POST /sign-in')).toHaveLength(1);
    expect(backends.callsTo('POST /v1/admin/session')).toEqual([]);
    // The address asked for names no page: it is not kept as the page to return to (#397).
    expect(view.path()).toBe('/acme/');
    expect(screen.queryByText('Page not found')).toBeNull();
  });

  it('lists who has access to the application, and offers nothing to change it', async () => {
    const backends = signedIn();
    await openConsole('/acme/admins', backends);
    expect(
      await screen.findByText(
        'The people who have access to this application, and their role in it. Access is managed in the workspace’s team.',
      ),
    ).toBeTruthy();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('ada@example.test')).toBeTruthy();
    expect(within(table).getAllByText('Owner').length).toBeGreaterThan(0);
    // An owner, and still no admin to add, manage or remove: the platform decides who has access.
    expect(screen.queryByRole('link', { name: /Add an admin/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Manage$/ })).toBeNull();
    expect(within(table).queryAllByRole('link')).toEqual([]);
    // Who has access is the workspace's team: the page leads there.
    expect(screen.getByRole('link', { name: 'Manage the team' })).toBeTruthy();
    expect(instanceLevelCalls(backends)).toEqual([]);
  });

  it('names the application in its settings menu, without a password page', async () => {
    await openConsole('/acme/admins', signedIn());
    const menu = await screen.findByRole('navigation', { name: 'Settings' });
    expect(within(menu).getByText('Application')).toBeTruthy();
    expect(within(menu).queryByText('Instance')).toBeNull();
    expect(within(menu).getByRole('link', { name: 'Admins' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'API keys' })).toBeTruthy();
    expect(within(menu).queryByRole('link', { name: 'Password' })).toBeNull();
    // The application's own settings, then the developer's account on the platform (Polar).
    expect(within(menu).getByRole('link', { name: 'General' })).toBeTruthy();
    expect(within(menu).getByText('Your account')).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Profile' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Security' })).toBeTruthy();
  });

  it('does not offer to let webhooks reach private addresses', async () => {
    const backends = signedIn();
    await openConsole('/acme/webhooks', backends);
    await screen.findByRole('heading', { name: 'Webhooks' });
    await waitFor(() =>
      expect(backends.callsTo('GET /v1/admin/webhooks/endpoints')).toHaveLength(1),
    );
    expect(screen.queryByText('Allow private addresses')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(instanceLevelCalls(backends)).toEqual([]);
  });

  it('speaks of the application in French too', async () => {
    localStorage.setItem('console_locale', 'fr');
    try {
      await openConsole('/', signedIn());
      expect(await screen.findByText('Préparer votre application')).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/instance/i);
    } finally {
      localStorage.removeItem('console_locale');
    }
  });
});
