import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubWorkspaceRole } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

const password = 'correct horse battery';
const ada = { email: 'ada@example.test', password, firstName: 'Ada' };
const bob = { email: 'bob@example.test', password, firstName: 'Bob' };
const cleo = { email: 'cleo@example.test', password, firstName: 'Cleo' };
const joined = '2026-12-01T12:00:00.000Z';

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

// Acme belongs to Acme Team: Ada owns it, Bob is an admin, Cleo a developer.
function team(as: string, roles: StubWorkspaceRole[] = ['owner', 'admin', 'developer']): Backends {
  return createBackends({
    developers: [ada, bob, cleo],
    applications: [{ slug: 'acme', name: 'Acme', workspace: 'ws_team_1' }],
    workspaces: [
      {
        name: 'Acme Team',
        members: ['dev_1', 'dev_2', 'dev_3'].map((developer, index) => ({
          developer,
          role: roles[index] ?? 'developer',
          joinedAt: joined,
        })),
      },
    ],
    instanceSession: as,
    platformSession: as,
  });
}

async function openTeam(backends: Backends) {
  const view = await openConsole('/acme/workspace/team', backends);
  await screen.findByRole('heading', { name: 'Team' });
  await screen.findByRole('list', { name: 'Members' });
  return view;
}

function teamOf(backends: Backends, id = 'ws_team_1') {
  return backends.workspaces.find((one) => one.id === id);
}

// Bob's own workspace, which invites Ada.
function bobs(backends: Backends) {
  return teamOf(backends, 'ws_dev_2');
}

function row(list: string, text: string): HTMLElement {
  const item = within(screen.getByRole('list', { name: list }))
    .getAllByRole('listitem')
    .find((one) => one.textContent?.includes(text));
  if (!item) throw new Error(`no row with ${text}`);
  return item;
}

describe('the team of a workspace', () => {
  it('lists the members, and lets an owner invite with any role', async () => {
    const backends = team(ada.email);
    const view = await openTeam(backends);
    expect(
      screen.getByText('The members of Acme Team work in all of its applications.'),
    ).toBeTruthy();
    expect(within(row('Members', 'Ada')).getByText('You')).toBeTruthy();
    expect(within(row('Members', 'Bob')).getByLabelText('Role of Bob')).toHaveProperty(
      'value',
      'admin',
    );
    expect(screen.getByText('No invitation is waiting.')).toBeTruthy();

    await view.user.click(screen.getByRole('button', { name: 'Invite' }));
    const dialog = await screen.findByRole('dialog');
    const roles = within(dialog).getByLabelText('Role');
    expect([...roles.querySelectorAll('option')].map((one) => one.value)).toEqual([
      'owner',
      'admin',
      'developer',
    ]);
    await view.user.type(within(dialog).getByLabelText('Email'), 'dan@example.test');
    await view.user.selectOptions(roles, 'admin');
    await view.user.click(within(dialog).getByRole('button', { name: 'Send the invitation' }));
    expect(await screen.findByText('An invitation was sent to dan@example.test.')).toBeTruthy();
    expect(backends.callsTo('POST /workspaces/ws_team_1/invitations')[0]?.body).toEqual({
      email: 'dan@example.test',
      role: 'admin',
    });
    expect(await screen.findByText('dan@example.test')).toBeTruthy();
    expect(within(row('Invitations', 'dan@')).getByText(/Invited by Ada/)).toBeTruthy();
  });

  it('says an address is already invited, under its field', async () => {
    const backends = team(ada.email);
    const view = await openTeam(backends);
    await view.user.click(screen.getByRole('button', { name: 'Invite' }));
    const dialog = await screen.findByRole('dialog');
    await view.user.type(within(dialog).getByLabelText('Email'), bob.email);
    await view.user.click(within(dialog).getByRole('button', { name: 'Send the invitation' }));
    expect(await within(dialog).findByText('This address is already a member.')).toBeTruthy();
  });

  it('sends an invitation again with a new link, and revokes it', async () => {
    const backends = team(ada.email);
    teamOf(backends)?.invitations.push({
      id: 'inv_old',
      token: 'invite-old',
      email: 'dan@example.test',
      role: 'developer',
      invitedBy: 'dev_2',
      createdAt: joined,
      expiresAt: '2026-12-08T12:00:00.000Z',
    });
    const view = await openTeam(backends);
    await view.user.click(
      within(row('Invitations', 'dan@')).getByRole('button', { name: 'Send again' }),
    );
    expect(
      await screen.findByText(
        'A new link was sent to dan@example.test; the previous one no longer works.',
      ),
    ).toBeTruthy();
    // The new invitation has its own id: revoking it uses that one.
    await waitFor(() => expect(teamOf(backends)?.invitations[0]?.id).not.toBe('inv_old'));
    const renewed = teamOf(backends)?.invitations[0]?.id ?? '';
    await view.user.click(await screen.findByRole('button', { name: 'Revoke' }));
    expect(await screen.findByText('The invitation for dan@example.test is revoked.')).toBeTruthy();
    expect(backends.callsTo(`DELETE /workspaces/ws_team_1/invitations/${renewed}`)).toHaveLength(1);
    expect(await screen.findByText('No invitation is waiting.')).toBeTruthy();
  });

  it('changes a role and removes a member', async () => {
    const backends = team(ada.email);
    const view = await openTeam(backends);
    await view.user.selectOptions(
      within(row('Members', 'Cleo')).getByLabelText('Role of Cleo'),
      'admin',
    );
    await waitFor(() => expect(teamOf(backends)?.members[2]?.role).toBe('admin'));

    await view.user.click(within(row('Members', 'Bob')).getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/their open console sessions included/)).toBeTruthy();
    await view.user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByText('Bob')).toBeNull());
    expect(teamOf(backends)?.members.map((one) => one.developer)).toEqual(['dev_1', 'dev_3']);
  });

  it('keeps an admin away from the owners, and from giving the owner role', async () => {
    const view = await openTeam(team(bob.email));
    expect(within(row('Members', 'Ada')).queryByLabelText('Role of Ada')).toBeNull();
    expect(within(row('Members', 'Ada')).getByText('Owner')).toBeTruthy();
    expect(within(row('Members', 'Cleo')).getByLabelText('Role of Cleo')).toBeTruthy();
    await view.user.click(screen.getByRole('button', { name: 'Invite' }));
    const roles = within(await screen.findByRole('dialog')).getByLabelText('Role');
    expect([...roles.querySelectorAll('option')].map((one) => one.value)).toEqual([
      'admin',
      'developer',
    ]);
  });

  it('shows a developer the members only, and lets them leave', async () => {
    const backends = team(cleo.email);
    const view = await openTeam(backends);
    expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull();
    expect(screen.queryByLabelText('Role of Bob')).toBeNull();
    expect(backends.callsTo('GET /workspaces/ws_team_1/invitations')).toHaveLength(0);
    await view.user.click(within(row('Members', 'Cleo')).getByRole('button', { name: 'Leave' }));
    const dialog = await screen.findByRole('alertdialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Leave the workspace' }));
    await waitFor(() => expect(view.loaded).toEqual(['/']));
  });

  it('refuses the last owner leaving', async () => {
    const view = await openTeam(team(ada.email));
    await view.user.click(within(row('Members', 'Ada')).getByRole('button', { name: 'Leave' }));
    const dialog = await screen.findByRole('alertdialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Leave the workspace' }));
    expect(await within(dialog).findByText('A workspace keeps at least one owner.')).toBeTruthy();
    expect(view.loaded).toEqual([]);
  });

  it('leads from the Admins page to the team', async () => {
    const view = await openConsole('/acme/admins', team(ada.email));
    await view.user.click(await screen.findByRole('link', { name: 'Manage the team' }));
    await waitFor(() => expect(view.path()).toBe('/acme/workspace/team'));
  });

  it('renames the workspace, an owner’s only', async () => {
    const backends = team(ada.email);
    const view = await openConsole('/acme/workspace/general', backends);
    const field = await screen.findByLabelText('Name');
    await view.user.clear(field);
    await view.user.type(field, 'Acme Studio');
    await view.user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(teamOf(backends)?.name).toBe('Acme Studio');
  });

  it('shows an admin the name without a way to change it', async () => {
    await openConsole('/acme/workspace/general', team(bob.email));
    expect(await screen.findByText('Only an owner can change it.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('offers the invitations received, and joins one', async () => {
    const backends = team(ada.email);
    backends.workspaces.push({
      id: 'ws_other',
      slug: 'other',
      name: 'Other Co',
      createdAt: joined,
      members: [{ developer: 'dev_2', role: 'owner', joinedAt: joined }],
      invitations: [
        {
          id: 'inv_9',
          token: 'invite-9',
          email: ada.email,
          role: 'developer',
          invitedBy: 'dev_2',
          createdAt: joined,
          expiresAt: '2026-12-17T12:00:00.000Z',
        },
      ],
    });
    backends.applications.push({
      id: 'app_other',
      slug: 'other-app',
      name: 'Other app',
      owner: 'dev_2',
      admins: [],
      workspace: 'ws_other',
    });
    const view = await openTeam(backends);
    const invitation = row('Invitations for you', 'Other Co');
    // Declining by id waits for the platform: the emailed link's page declines.
    expect(within(invitation).queryByRole('button', { name: 'Decline' })).toBeNull();
    await view.user.click(within(invitation).getByRole('button', { name: 'Join' }));
    await waitFor(() => expect(view.loaded).toEqual(['/other-app/']));
    expect(backends.workspaces.at(-1)?.members.map((one) => one.developer)).toContain('dev_1');
  });
});

describe('deleting a workspace application', () => {
  it('is open to the workspace’s admins', async () => {
    const backends = team(bob.email);
    const view = await openConsole('/acme/settings/general', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Delete application' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Acme?' });
    await view.user.type(within(dialog).getByLabelText('Type acme to confirm'), 'acme');
    await view.user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() =>
      expect(backends.applications.some((one) => one.slug === 'acme')).toBe(false),
    );
  });

  it('is not offered to its developers', async () => {
    await openConsole('/acme/settings/general', team(cleo.email));
    expect(
      await screen.findByText('Only an owner or an admin of its workspace can delete it.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete application' })).toBeNull();
  });
});

// Bob's workspace invited Ada as an admin.
function invited(session?: string): Backends {
  const backends = createBackends({
    developers: [ada, bob],
    applications: [{ slug: 'acme', name: 'Acme', owner: 'dev_2', workspace: 'ws_dev_2' }],
    ...(session ? { platformSession: session } : {}),
  });
  bobs(backends)?.invitations.push({
    id: 'inv_1',
    token: 'invite-1',
    email: ada.email,
    role: 'admin',
    invitedBy: 'dev_2',
    createdAt: joined,
    expiresAt: '2026-12-17T12:00:00.000Z',
  });
  return backends;
}

describe('an invitation link', () => {
  it('signs the invited developer in, then joins and opens the workspace', async () => {
    const backends = invited();
    const view = await openConsole('/invitations#invite-1', backends);
    expect(
      await screen.findByText('You are invited to join Bob’s workspace as Admin.'),
    ).toBeTruthy();
    // The token leaves the address at once.
    expect(window.location.hash).toBe('');
    await view.user.click(screen.getByRole('link', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Sign in to Console' });
    await view.user.type(screen.getByLabelText('Email'), ada.email);
    await view.user.type(screen.getByLabelText('Password'), password);
    await view.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(view.loaded).toEqual(['/invitations']));
    view.close();

    const back = await openConsole('/invitations', backends);
    await back.user.click(await screen.findByRole('button', { name: 'Join Bob’s workspace' }));
    await waitFor(() => expect(back.loaded).toEqual(['/acme/']));
    expect(backends.callsTo('POST /invitations/accept')[0]?.body).toEqual({ token: 'invite-1' });
    expect(sessionStorage.length).toBe(0);
  });

  it('offers to create an account for an address without one', async () => {
    const backends = invited();
    bobs(backends)?.invitations.push({
      id: 'inv_2',
      token: 'invite-2',
      email: 'new@example.test',
      role: 'developer',
      invitedBy: 'dev_2',
      createdAt: joined,
      expiresAt: '2026-12-17T12:00:00.000Z',
    });
    await openConsole('/invitations#invite-2', backends);
    expect(await screen.findByRole('link', { name: 'Create an account' })).toBeTruthy();
  });

  it('tells a developer signed in with another address', async () => {
    await openConsole('/invitations#invite-1', invited(bob.email));
    expect(
      await screen.findByText(
        `You are signed in as ${bob.email}, but this invitation is for ${ada.email}.`,
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Join/ })).toBeNull();
  });

  it('declines without joining', async () => {
    const backends = invited(ada.email);
    const view = await openConsole('/invitations#invite-1', backends);
    await view.user.click(await screen.findByRole('button', { name: 'Decline' }));
    expect(await screen.findByRole('heading', { name: 'Invitation declined' })).toBeTruthy();
    expect(bobs(backends)?.invitations).toEqual([]);
    expect(bobs(backends)?.members).toHaveLength(1);
  });

  it('says a used or unknown link is no longer valid', async () => {
    await openConsole('/invitations#invite-9', invited(ada.email));
    expect(
      await screen.findByRole('heading', { name: 'This invitation is no longer valid' }),
    ).toBeTruthy();
  });
});

describe('a new application in a workspace', () => {
  it('asks which workspace when the developer may create in several', async () => {
    const backends = createBackends({
      developers: [ada],
      workspaces: [
        {
          name: 'Acme Team',
          members: [{ developer: 'dev_1', role: 'admin', joinedAt: joined }],
        },
        {
          name: 'Read Only Co',
          members: [{ developer: 'dev_1', role: 'developer', joinedAt: joined }],
        },
      ],
      platformSession: ada.email,
    });
    const view = await openConsole('/new', backends);
    const choice = await screen.findByLabelText('Workspace');
    expect([...choice.querySelectorAll('option')].map((one) => one.textContent)).toEqual([
      'Ada’s workspace',
      'Acme Team',
    ]);
    await view.user.selectOptions(choice, 'ws_team_1');
    await view.user.type(screen.getByLabelText('Name'), 'Acme');
    await view.user.click(screen.getByRole('button', { name: 'Create the application' }));
    await waitFor(() => expect(view.loaded).toEqual(['/acme/']));
    expect(backends.callsTo('POST /applications')[0]?.body).toEqual({
      name: 'Acme',
      slug: 'acme',
      workspaceId: 'ws_team_1',
    });
  });
});
