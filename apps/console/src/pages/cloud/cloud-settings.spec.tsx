import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const developer = { email: 'ada@example.test', password: 'correct horse battery' };
const acme = { slug: 'acme', name: 'Acme' };
const beta = { slug: 'beta', name: 'Beta' };

afterEach(() => vi.unstubAllGlobals());

function signedIn(
  applications: { slug: string; name: string; admins?: string[]; owner?: string }[],
): Backends {
  return createBackends({
    developers: [developer, { email: 'grace@example.test' }],
    applications,
    instanceSession: developer.email,
    platformSession: developer.email,
  });
}

async function openGeneral(backends: Backends) {
  const view = await openConsole('/acme/settings/general', backends);
  await screen.findByRole('heading', { name: 'General' });
  return view;
}

async function deleteOpenApplication(view: Awaited<ReturnType<typeof openGeneral>>, typed: string) {
  await view.user.click(screen.getByRole('button', { name: 'Delete application' }));
  const dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme?' });
  const confirm = within(dialog).getByRole('button', { name: 'Delete permanently' });
  expect(confirm.hasAttribute('disabled')).toBe(true);
  await view.user.type(within(dialog).getByLabelText('Type acme to confirm'), typed);
  expect(confirm.hasAttribute('disabled')).toBe(false);
  await view.user.click(confirm);
  return dialog;
}

describe('the application settings in cloud mode', () => {
  it('lead from the settings menu to General, with what identifies the application', async () => {
    const view = await openConsole('/acme/', signedIn([acme]));
    await view.user.click(await screen.findByRole('link', { name: 'Settings' }));
    await waitFor(() => expect(view.path()).toBe('/acme/settings/general'));
    expect(await screen.findByText('Identifiers')).toBeTruthy();
    expect(screen.getByText('acme')).toBeTruthy();
    expect(screen.getByText('app_1')).toBeTruthy();
    const menu = screen.getByRole('navigation', { name: 'Settings' });
    expect(within(menu).getByRole('link', { name: 'General' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('deletes the open application, then opens another one the developer has', async () => {
    const backends = signedIn([acme, beta]);
    const view = await openGeneral(backends);
    // The slug is taken whatever its case and the spaces around it.
    await deleteOpenApplication(view, '  ACME ');
    await waitFor(() => expect(view.loaded).toEqual(['/beta/']));
    expect(backends.callsTo('POST /applications/acme/deletion')[0]?.body).toEqual({
      confirmation: 'ACME',
    });
    expect(backends.applications.map((one) => one.slug)).toEqual(['default', 'beta']);
  });

  it('leads to creating an application when the last one is deleted', async () => {
    const view = await openGeneral(signedIn([acme]));
    await deleteOpenApplication(view, 'acme');
    await waitFor(() => expect(view.loaded).toEqual(['/new']));
  });

  it('words the platform refusing the deletion, and stays', async () => {
    const backends = signedIn([acme]);
    backends.fail(
      'POST /applications/acme/deletion',
      { status: 409, body: { code: 'deletion_blocked', message: '' } },
      1,
    );
    const view = await openGeneral(backends);
    const dialog = await deleteOpenApplication(view, 'acme');
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'This application cannot be deleted right now.',
    );
    expect(view.loaded).toEqual([]);
  });

  it('says to wait when the platform limits deletions', async () => {
    const backends = signedIn([acme]);
    backends.fail(
      'POST /applications/acme/deletion',
      {
        status: 429,
        body: { code: 'too_many_requests', message: '' },
        headers: { 'retry-after': '30' },
      },
      1,
    );
    const view = await openGeneral(backends);
    const dialog = await deleteOpenApplication(view, 'acme');
    expect((await within(dialog).findByRole('alert')).textContent).toContain('Too many attempts.');
    expect(view.loaded).toEqual([]);
  });

  it('leaves deleting to the owner', async () => {
    const backends = signedIn([{ ...acme, owner: 'dev_2', admins: ['dev_1'] }]);
    await openGeneral(backends);
    expect(
      await screen.findByText('Only an owner or an admin of its workspace can delete it.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete application' })).toBeNull();
  });

  it('deletes, from the account deletion, an application the developer alone owns', async () => {
    const backends = signedIn([acme, beta]);
    const view = await openConsole('/acme/account', backends);
    await screen.findByRole('heading', { name: 'Profile' });
    await view.user.click(screen.getByRole('button', { name: 'Delete account' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete your account?' });
    await view.user.type(within(dialog).getByLabelText('Password'), developer.password);
    await view.user.type(
      within(dialog).getByLabelText(`Type ${developer.email} to confirm`),
      developer.email,
    );
    await view.user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await within(dialog).findByText('beta');

    await view.user.click(within(dialog).getByRole('button', { name: 'Delete Beta' }));
    const nested = await screen.findByRole('alertdialog', { name: 'Delete Beta?' });
    await view.user.type(within(nested).getByLabelText('Type beta to confirm'), 'beta');
    await view.user.click(within(nested).getByRole('button', { name: 'Delete permanently' }));

    await waitFor(() => expect(within(dialog).queryByText('beta')).toBeNull());
    expect(within(dialog).getByText('acme')).toBeTruthy();
    expect(view.loaded).toEqual([]);
    expect(backends.applications.map((one) => one.slug)).toEqual(['default', 'acme']);
  });
});
