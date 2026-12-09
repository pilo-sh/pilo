import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const limited = { status: 429, body: { code: 'too_many_requests', message: 'Slow down' } };

afterEach(() => vi.unstubAllGlobals());

async function signUp(backends: Backends, password = developer.password) {
  const view = await openConsole('/sign-up', backends);
  await view.user.type(await screen.findByLabelText('First name'), 'Ada');
  await view.user.type(screen.getByLabelText('Email'), developer.email);
  await view.user.type(screen.getByLabelText('Password'), password);
  await view.user.click(screen.getByRole('button', { name: 'Create the account' }));
  return view;
}

// Up to the page asking for the code.
async function reachVerify(backends: Backends) {
  const view = await signUp(backends);
  await screen.findByLabelText('Code');
  return view;
}

describe('the cloud sign-up page', () => {
  it('creates the account, asks for the emailed code, then for a first application', async () => {
    const backends = createBackends({ retryAfter: 30 });
    const view = await signUp(backends);
    expect(await screen.findByText('Check your email')).toBeTruthy();
    expect(view.path()).toBe('/sign-up/verify');
    expect(screen.getByText(/We sent a code to ada@example.test\./)).toBeTruthy();
    expect(backends.callsTo('POST /sign-up')[0]?.body).toEqual({ ...developer, firstName: 'Ada' });
    // Nothing of the sign-up is in the address, and the password is kept nowhere.
    expect(window.location.href).not.toContain('ada');
    expect(JSON.stringify(window.history.state)).not.toContain(developer.password);

    await view.user.type(screen.getByLabelText('Code'), '123456');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Create an application')).toBeTruthy();
    expect(view.path()).toBe('/new');
    expect(backends.callsTo('POST /sign-up/verify')[0]?.body).toEqual({
      email: developer.email,
      code: '123456',
    });
    expect(screen.getByText('Signed in as ada@example.test.')).toBeTruthy();
    // The instance does not know the developer yet: nothing to exchange.
    expect(backends.callsTo('POST /v1/admin/session/exchange')).toEqual([]);
  });

  it('is reached from the sign-in page, and leads back to it', async () => {
    const view = await openConsole('/sign-in', createBackends());
    await view.user.click(await screen.findByRole('link', { name: 'Create an account' }));
    expect(await screen.findByText('Create your account')).toBeTruthy();
    expect(view.path()).toBe('/sign-up');
    await view.user.click(screen.getByRole('link', { name: 'Sign in' }));
    expect(await screen.findByText('Use your developer account.')).toBeTruthy();
  });

  it('says under the email that an account already uses it', async () => {
    const backends = createBackends({ developers: [developer] });
    const view = await signUp(backends);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('An account already uses this address.');
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(view.path()).toBe('/sign-up');
  });

  it('says what the platform did not accept', async () => {
    const view = await signUp(createBackends(), 'short');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Some of this was not accepted.',
    );
    expect(view.path()).toBe('/sign-up');
  });

  it('says a blocked address is blocked', async () => {
    const backends = createBackends();
    backends.fail('POST /sign-up', { status: 403, body: { code: 'blocked', message: 'No' } });
    await signUp(backends);
    expect((await screen.findByRole('alert')).textContent).toContain('This account is blocked.');
  });

  it('counts down the wait of a limit', async () => {
    const backends = createBackends();
    backends.fail('POST /sign-up', { ...limited, headers: { 'retry-after': '45' } });
    await signUp(backends);
    const waiting = await screen.findByRole('button', { name: 'Try again in 45 s' });
    expect(waiting).toHaveProperty('disabled', true);
    expect(screen.getByRole('alert').textContent).toContain('Wait 45 seconds, then try again.');
    await screen.findByRole('button', { name: 'Try again in 44 s' });
  });

  it('says the service is unavailable when the platform does not answer', async () => {
    const backends = createBackends();
    backends.fail('POST /sign-up', 'network');
    const view = await signUp(backends);
    expect((await screen.findByRole('alert')).textContent).toContain('The service is unavailable.');
    expect(view.path()).toBe('/sign-up');
  });
});

describe('the cloud verification page', () => {
  it('asks for the six digits before calling the platform', async () => {
    const backends = createBackends();
    const view = await reachVerify(backends);
    await view.user.type(screen.getByLabelText('Code'), '12ab3');
    expect(screen.getByLabelText('Code')).toHaveProperty('value', '123');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enter the 6 digits of the code.');
    expect(backends.callsTo('POST /sign-up/verify')).toEqual([]);
  });

  it('says under the field that a code is wrong, then accepts the right one', async () => {
    const backends = createBackends();
    const view = await reachVerify(backends);
    await view.user.type(screen.getByLabelText('Code'), '000000');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This code is wrong or has expired.',
    );
    expect(screen.getByLabelText('Code').getAttribute('aria-invalid')).toBe('true');
    await view.user.clear(screen.getByLabelText('Code'));
    await view.user.type(screen.getByLabelText('Code'), '123456');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(view.path()).toBe('/new'));
  });

  it('holds a new code back for the wait the platform gave, then sends one', async () => {
    const backends = createBackends({ retryAfter: 2 });
    const view = await reachVerify(backends);
    const waiting = await screen.findByRole('button', { name: 'Send a new code in 2 s' });
    expect(waiting).toHaveProperty('disabled', true);
    await view.user.click(waiting);
    expect(backends.callsTo('POST /sign-up/code')).toEqual([]);

    const ready = await screen.findByRole('button', { name: 'Send a new code' });
    await view.user.click(ready);
    expect((await screen.findByRole('status')).textContent).toContain('A new code is on its way.');
    expect(backends.callsTo('POST /sign-up/code')[0]?.body).toEqual({ email: developer.email });
    // The wait starts again, and the new code is the one that works.
    expect(screen.getByRole('button', { name: /Send a new code in \d s/ })).toHaveProperty(
      'disabled',
      true,
    );
    await view.user.type(screen.getByLabelText('Code'), '654321');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(view.path()).toBe('/new'));
  });

  it('counts down a limit on new codes', async () => {
    const backends = createBackends({ retryAfter: 0 });
    backends.fail('POST /sign-up/code', { ...limited, headers: { 'retry-after': '120' } });
    const view = await reachVerify(backends);
    await view.user.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByRole('button', { name: 'Send a new code in 2 min' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByRole('alert').textContent).toContain('Too many attempts.');
    // Confirming a code stays possible meanwhile.
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveProperty('disabled', false);
  });

  it('counts down a limit on codes tried', async () => {
    const backends = createBackends({ retryAfter: 0 });
    backends.fail('POST /sign-up/verify', { ...limited, headers: { 'retry-after': '30' } });
    const view = await reachVerify(backends);
    await view.user.type(screen.getByLabelText('Code'), '123456');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('button', { name: 'Try again in 30 s' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByRole('alert').textContent).toContain('Wait 30 seconds, then try again.');
  });

  it('says the service is unavailable when the platform does not answer', async () => {
    const backends = createBackends({ retryAfter: 0 });
    const view = await reachVerify(backends);
    backends.fail('POST /sign-up/verify', 'network', 1);
    await view.user.type(screen.getByLabelText('Code'), '123456');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await screen.findByRole('alert')).textContent).toContain('The service is unavailable.');
    backends.fail('POST /sign-up/code', { status: 500 }, 1);
    await view.user.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(backends.callsTo('POST /sign-up/code')).toHaveLength(1));
    expect((await screen.findByRole('alert')).textContent).toContain('The service is unavailable.');
    expect(view.path()).toBe('/sign-up/verify');
  });

  it('leads back to the sign-up when opened without one before it', async () => {
    const view = await openConsole('/sign-up/verify', createBackends());
    expect(await screen.findByText('Create your account')).toBeTruthy();
    expect(view.path()).toBe('/sign-up');
  });
});
