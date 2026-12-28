import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends, exchangedToken } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };

afterEach(() => vi.unstubAllGlobals());

// A developer signed in to the platform, without an application: the console opens on /new.
function newcomer(): Backends {
  return createBackends({ developers: [developer], platformSession: developer.email });
}

async function openNew(backends: Backends) {
  const view = await openConsole('/new', backends);
  await screen.findByLabelText('Name');
  return view;
}

describe('the cloud new-application page', () => {
  it('creates the application, signs in to the instance and opens it', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    await view.user.type(screen.getByLabelText('Name'), 'Café de l’Été');
    // The slug follows the name.
    expect(screen.getByLabelText('Slug')).toHaveProperty('value', 'cafe-de-l-ete');
    expect(screen.getByText('Its address in the console: /cafe-de-l-ete')).toBeTruthy();
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    await waitFor(() => expect(view.loaded).toEqual(['/cafe-de-l-ete/']));
    expect(backends.callsTo('POST /applications')[0]?.body).toEqual({
      name: 'Café de l’Été',
      slug: 'cafe-de-l-ete',
      workspaceId: 'ws_dev_1',
    });
    const order = backends.calls.map((call) => `${call.method} ${call.url}`);
    expect(order.slice(-3)).toEqual([
      'POST https://platform.example.test/v1/applications',
      'POST https://platform.example.test/v1/console-session',
      'POST /v1/admin/session/exchange',
    ]);
    const token = exchangedToken(backends) ?? '';
    expect(token).toMatch(/^one-time-/);
    expect(window.location.href).not.toContain(token);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(token);
    view.close();

    // The console, loaded again under the slug, is signed in and on the application.
    const again = await openConsole('/cafe-de-l-ete/', backends);
    await screen.findByRole('button', { name: 'Account menu of Ada' });
    expect(again.path()).toBe('/cafe-de-l-ete/');
  });

  it('keeps a slug the developer wrote, whatever the name becomes', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    await view.user.type(screen.getByLabelText('Name'), 'Acme');
    await view.user.clear(screen.getByLabelText('Slug'));
    await view.user.type(screen.getByLabelText('Slug'), 'Acme-EU');
    await view.user.type(screen.getByLabelText('Name'), ' Europe');
    expect(screen.getByLabelText('Slug')).toHaveProperty('value', 'acme-eu');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    await waitFor(() => expect(view.loaded).toEqual(['/acme-eu/']));
    expect(backends.callsTo('POST /applications')[0]?.body).toEqual({
      name: 'Acme Europe',
      slug: 'acme-eu',
      workspaceId: 'ws_dev_1',
    });
  });

  it('refuses a missing name or a slug the instance would refuse, before any call', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    const alerts = (await screen.findAllByRole('alert')).map((alert) => alert.textContent);
    expect(alerts).toEqual([
      'Give the application a name.',
      'Lowercase letters, digits and dashes, 63 characters at most, no dash first or last.',
    ]);
    await view.user.type(screen.getByLabelText('Name'), 'Acme');
    await view.user.clear(screen.getByLabelText('Slug'));
    await view.user.type(screen.getByLabelText('Slug'), '-acme-');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    expect(screen.getByLabelText('Slug').getAttribute('aria-invalid')).toBe('true');
    expect(backends.callsTo('POST /applications')).toEqual([]);
  });

  it('says under the slug that it is taken, and lets the developer choose another', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    await view.user.type(screen.getByLabelText('Name'), 'Default');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This slug is already taken.');
    expect(screen.getByLabelText('Slug').getAttribute('aria-invalid')).toBe('true');
    await view.user.clear(screen.getByLabelText('Slug'));
    await view.user.type(screen.getByLabelText('Slug'), 'default-2');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    await waitFor(() => expect(view.loaded).toEqual(['/default-2/']));
  });

  it('says what the platform did not accept: a word the console keeps for itself', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    await view.user.type(screen.getByLabelText('Name'), 'New');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Some of this was not accepted.',
    );
    expect(view.loaded).toEqual([]);
  });

  it('says the session has ended when the platform no longer knows the developer', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    backends.platformSession = null;
    await view.user.type(screen.getByLabelText('Name'), 'Acme');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Your session has ended.');
  });

  it('says the service is unavailable when the platform does not answer', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    backends.fail('POST /applications', 'network', 1);
    await view.user.type(screen.getByLabelText('Name'), 'Acme');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    expect((await screen.findByRole('alert')).textContent).toContain('The service is unavailable.');
    // Nothing was created: the same form goes through next time.
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    await waitFor(() => expect(view.loaded).toEqual(['/acme/']));
  });

  it('opens an application that was created but could not be opened, without creating it twice', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    backends.fail('POST /console-session', { status: 503 }, 1);
    await view.user.type(screen.getByLabelText('Name'), 'Acme');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      'Acme is created, but it could not be opened.',
    );
    expect(screen.getByRole('alert').textContent).toContain('The service is unavailable.');
    expect(screen.getByLabelText('Name')).toHaveProperty('disabled', true);
    await view.user.click(screen.getByRole('button', { name: 'Open the application' }));
    await waitFor(() => expect(view.loaded).toEqual(['/acme/']));
    expect(backends.callsTo('POST /applications')).toHaveLength(1);
  });

  it('names the developer and lets them sign out, without a session on the instance', async () => {
    const backends = newcomer();
    const view = await openNew(backends);
    expect(screen.getByText('Signed in as ada@example.test.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back to the console' })).toBeNull();
    await view.user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in');
    expect(backends.platformSession).toBeNull();
    expect(backends.callsTo('POST /sign-out')).toHaveLength(1);
    // The instance had no session to end.
    expect(backends.callsTo('DELETE /v1/admin/session')).toEqual([]);
  });

  it('asks a visitor the platform does not know to sign in', async () => {
    const view = await openConsole('/new', createBackends({ developers: [developer] }));
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in');
  });

  it('says so when the platform cannot say who a signed-in developer is', async () => {
    const backends = createBackends({
      developers: [developer],
      applications: [{ slug: 'acme', name: 'Acme' }],
      platformSession: developer.email,
      instanceSession: developer.email,
    });
    backends.fail('GET /session', 'network', 1);
    const view = await openConsole('/new', backends);
    expect((await screen.findByRole('alert')).textContent).toContain('The service is unavailable.');
    await view.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Name')).toBeTruthy();
  });
});
