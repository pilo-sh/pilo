import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';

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
    await view.user.type(screen.getByLabelText('Password'), 'operator pass');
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
    await view.user.type(screen.getByLabelText('Password'), 'operator pass');
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(view.path()).toBe('/default/products'));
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

  it('keeps the admin form at /sign-in/operator too', async () => {
    const view = await openConsole('/sign-in/operator', createBackends({ platformUrl: null }));
    expect(await screen.findByText('Use your admin account on this instance.')).toBeTruthy();
    expect(view.path()).toBe('/sign-in/operator');
  });

  it('stays self-hosted when its settings cannot be read', async () => {
    const backends = createBackends();
    backends.fail('GET /v1/admin/console', { status: 500 });
    await openConsole('/sign-in', backends);
    expect(await screen.findByText('Use your admin account on this instance.')).toBeTruthy();
    expect(backends.calls.every((call) => call.url.startsWith('/'))).toBe(true);
  });
});
