import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };

afterEach(() => vi.unstubAllGlobals());

function signedIn(): Backends {
  return createBackends({
    developers: [developer],
    applications: [acme],
    instanceSession: developer.email,
    platformSession: developer.email,
  });
}

async function openAccount(backends: Backends) {
  const view = await openConsole('/acme/account', backends);
  await screen.findByRole('heading', { name: 'Profile' });
  return view;
}

async function openSecurity(backends: Backends) {
  const view = await openConsole('/acme/account/security', backends);
  await screen.findByRole('heading', { name: 'Security' });
  return view;
}

describe('the developer account page', () => {
  it('opens from the avatar menu', async () => {
    const view = await openConsole('/acme/', signedIn());
    await view.user.click(await screen.findByRole('button', { name: 'Account menu of Ada' }));
    await view.user.click(await screen.findByRole('menuitem', { name: 'Your account' }));
    await waitFor(() => expect(view.path()).toBe('/acme/account'));
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeTruthy();
  });

  it('saves the first name', async () => {
    const backends = signedIn();
    const view = await openAccount(backends);
    const field = await screen.findByLabelText('First name');
    await view.user.clear(field);
    await view.user.type(field, 'Augusta');
    await view.user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Profile saved.')).toBeTruthy();
    expect(backends.callsTo('PATCH /account')[0]?.body).toEqual({ firstName: 'Augusta' });
    expect(backends.callsTo('PATCH /account')[0]?.contentType).toBe('application/json');
  });

  it('changes the password, and says a wrong current one is wrong', async () => {
    const backends = signedIn();
    const view = await openSecurity(backends);
    await view.user.type(screen.getByLabelText('Current password'), 'not it');
    await view.user.type(screen.getByLabelText('New password'), 'a brand new secret');
    await view.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Incorrect password.');

    await view.user.clear(screen.getByLabelText('Current password'));
    await view.user.type(screen.getByLabelText('Current password'), developer.password);
    await view.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText(/Your other sessions have ended/)).toBeTruthy();
    expect(backends.developers[0]?.password).toBe('a brand new secret');
  });

  it('changes the email once the code sent to the new address comes back', async () => {
    const backends = signedIn();
    const view = await openSecurity(backends);
    await view.user.click(screen.getByRole('button', { name: 'Change address' }));
    const dialog = await screen.findByRole('dialog');
    await view.user.type(within(dialog).getByLabelText('New address'), 'augusta@example.test');
    await view.user.type(within(dialog).getByLabelText('Current password'), developer.password);
    await view.user.click(within(dialog).getByRole('button', { name: 'Send the code' }));

    expect(await screen.findByText('Waiting for confirmation: augusta@example.test')).toBeTruthy();
    await view.user.type(screen.getByLabelText('Code'), '246810');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Email address changed.')).toBeTruthy();
    expect(screen.getByText('augusta@example.test')).toBeTruthy();
    expect(backends.developers[0]?.email).toBe('augusta@example.test');
  });

  it('cancels a pending email change', async () => {
    const backends = signedIn();
    const pending = backends.developers[0];
    if (pending) pending.pendingEmail = 'augusta@example.test';
    const view = await openSecurity(backends);
    await view.user.click(await screen.findByRole('button', { name: 'Cancel the change' }));
    await waitFor(() => expect(screen.queryByText(/Waiting for confirmation/)).toBeNull());
    expect(backends.callsTo('DELETE /account/email')[0]?.contentType).toBe('application/json');
  });

  it('names the applications a sole owner must delete or transfer first', async () => {
    const backends = signedIn();
    const view = await openAccount(backends);
    await view.user.click(screen.getByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Delete permanently' });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.type(
      within(dialog).getByLabelText(`Type ${developer.email} to confirm`),
      developer.email,
    );
    await view.user.click(confirm);
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Delete or transfer these applications first.',
    );
    expect(within(dialog).getByText('acme')).toBeTruthy();
    expect(view.path()).toBe('/acme/account');
  });

  it('deletes the account and signs out', async () => {
    const backends = signedIn();
    const view = await openAccount(backends);
    // Someone else owns the application now: nothing holds the account back.
    const application = backends.applications.find((one) => one.slug === acme.slug);
    if (application) application.owner = 'dev_other';
    await view.user.click(screen.getByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('alertdialog');
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.type(
      within(dialog).getByLabelText(`Type ${developer.email} to confirm`),
      developer.email,
    );
    await view.user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(view.path()).toBe('/sign-in'));
    expect(backends.callsTo('POST /account/deletion')[0]?.body).toEqual({
      password: developer.password,
      confirmation: developer.email,
    });
    expect(backends.developers).toEqual([]);
  });

  it('shows the new first name in the avatar, as the instance now has it', async () => {
    const backends = signedIn();
    const view = await openAccount(backends);
    const field = await screen.findByLabelText('First name');
    await view.user.clear(field);
    await view.user.type(field, 'Augusta');
    await view.user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: 'Account menu of Augusta' })).toBeTruthy();
  });

  it('says an account without a password sets one first', async () => {
    const backends = createBackends({
      developers: [{ ...developer, password: '' }],
      applications: [acme],
      instanceSession: developer.email,
      platformSession: developer.email,
    });
    const view = await openSecurity(backends);
    await view.user.type(screen.getByLabelText('Current password'), 'anything');
    await view.user.type(screen.getByLabelText('New password'), 'a brand new secret');
    await view.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'This account has no password yet.',
    );
  });

  it('drops a pending email another account took meanwhile, and says so', async () => {
    const backends = signedIn();
    const waiting = backends.developers[0];
    if (waiting) waiting.pendingEmail = 'taken@example.test';
    backends.developers.push({
      ...backends.developers[0]!,
      id: 'dev_2',
      email: 'taken@example.test',
      pendingEmail: null,
    });
    const view = await openSecurity(backends);
    await view.user.type(await screen.findByLabelText('Code'), '246810');
    await view.user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Another account just took this address.')).toBeTruthy();
    expect(screen.queryByText(/Waiting for confirmation/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Change address' })).toBeTruthy();
  });

  it('takes the typed email whatever its case, and words each refusal', async () => {
    const backends = signedIn();
    const view = await openAccount(backends);
    await view.user.click(screen.getByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('alertdialog');
    await view.user.type(within(dialog).getByLabelText('Password'), 'not the password');
    await view.user.type(
      within(dialog).getByLabelText(`Type ${developer.email} to confirm`),
      `  ${developer.email.toUpperCase()} `,
    );
    const confirm = within(dialog).getByRole('button', { name: 'Delete permanently' });
    expect(confirm.hasAttribute('disabled')).toBe(false);
    // Sole ownership is checked before the password: nothing else is said yet.
    await view.user.click(confirm);
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Delete or transfer these applications first.',
    );
    for (const [code, words] of [
      ['owns_organizations', 'This account still owns a team workspace.'],
      ['active_subscriptions', 'This account still has active subscriptions.'],
    ] as const) {
      backends.fail('POST /account/deletion', { status: 409, body: { code, message: '' } }, 1);
      await view.user.click(confirm);
      await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain(words));
    }
  });
});
