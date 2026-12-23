import { describe, expect, it } from 'vitest';
import {
  AccessPendingError,
  AccessRequestNotPendingError,
  AccessRequestsNotConfiguredError,
  AlreadyMemberError,
  EmailNotVerifiedError,
  InvitationEmailMismatchError,
  InvitationNotPendingError,
  InvitationsNotConfiguredError,
  OrganizationConversionRequiredError,
  OrganizationNotFoundError,
  OwnerRequiredError,
  PermissionDeniedError,
} from '../domain/errors.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import { CancelAccessRequest } from './cancel-access-request.js';
import { CreateOrganization } from './create-organization.js';
import { DecideAccessRequest } from './decide-access-request.js';
import { InspectInvitation } from './inspect-invitation.js';
import { InvitationViews } from './invitation-views.js';
import { InviteMember } from './invite-member.js';
import { ListAccessRequests } from './list-access-requests.js';
import { ListMyInvitations } from './list-my-invitations.js';
import { OrganizationAccess } from './organization-access.js';
import { ReadOrganizationDirectory } from './read-organization-directory.js';
import { RequestAccess } from './request-access.js';
import {
  AcceptInvitation,
  AcceptInvitationById,
  DeclineInvitation,
} from './respond-to-invitation.js';
import { RevokeInvitation } from './revoke-invitation.js';
import {
  CountingRateLimiter,
  InMemoryAccessRequests,
  InMemoryInvitations,
  InMemoryMemberships,
  InMemoryOrganizations,
  InMemoryOrganizationSettings,
  InMemoryPeople,
  InMemoryRoles,
  RecordingAccessGranter,
  RecordingNotifier,
  SequentialTokens,
} from './testing.js';

// The first page of a list, as the API asks it by default.
const FIRST_PAGE = { limit: 100 };

const start = new Date('2026-10-05T10:00:00Z');
const EIGHT_DAYS_IN_MS = 8 * 86_400_000;

// How an attempt was refused; null when it was not.
function failure(attempt: Promise<unknown>) {
  return attempt.then(
    () => null,
    (error: Error) => ({ name: error.name, message: error.message }),
  );
}

async function setup() {
  let now = start;
  const clock = () => now;
  const people = new InMemoryPeople();
  people.add('ada', {
    accountId: 'usr_ada',
    firstName: 'Ada',
    hasAccess: true,
    email: 'ada@example.com',
  });
  people.add('bob', {
    accountId: 'usr_bob',
    firstName: 'Bob',
    hasAccess: true,
    email: 'bob@example.com',
  });
  people.add('eve', {
    accountId: 'usr_eve',
    firstName: 'Eve',
    hasAccess: false,
    email: 'eve@example.com',
  });
  const memberships = new InMemoryMemberships();
  const roles = new InMemoryRoles(start, memberships);
  const organizations = new InMemoryOrganizations(memberships, roles);
  const settings = new InMemoryOrganizationSettings();
  settings.state.invitationUrlTemplate = 'https://app.example.com/invite?token={token}';
  settings.state.accessRequestUrlTemplate =
    'https://app.example.com/o/{organizationId}/requests/{requestId}';
  const invitations = new InMemoryInvitations(memberships);
  const requests = new InMemoryAccessRequests(memberships);
  const tokens = new SequentialTokens();
  const notifier = new RecordingNotifier();
  const granter = new RecordingAccessGranter(people);
  const rateLimiter = new CountingRateLimiter();
  const access = new OrganizationAccess(people, organizations);
  const views = new InvitationViews(organizations, roles, people);
  const create = new CreateOrganization(access, organizations, settings, clock);
  const { organization } = await create.execute({ sessionToken: 'ada', name: 'Acme' });
  return {
    organizationId: organization.id,
    create,
    people,
    memberships,
    settings,
    invitations,
    requests,
    notifier,
    granter,
    tick: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    invite: new InviteMember({
      access,
      invitations,
      memberships,
      roles,
      settings,
      accounts: people,
      tokens,
      notifier,
      rateLimiter,
      views,
      clock,
    }),
    revoke: new RevokeInvitation(access, invitations, clock),
    directory: new ReadOrganizationDirectory(
      organizations,
      memberships,
      invitations,
      roles,
      people,
      views,
      clock,
    ),
    organizations,
    inspect: new InspectInvitation(invitations, tokens, views, clock),
    accept: new AcceptInvitation(
      access,
      invitations,
      tokens,
      organizations,
      settings,
      granter,
      clock,
    ),
    acceptById: new AcceptInvitationById(
      access,
      invitations,
      organizations,
      settings,
      granter,
      clock,
    ),
    decline: new DeclineInvitation(access, invitations, tokens, clock),
    mine: new ListMyInvitations(access, invitations, views, clock),
    requestAccess: new RequestAccess({
      access,
      organizations,
      memberships,
      requests,
      roles,
      settings,
      accounts: people,
      notifier,
      rateLimiter,
      clock,
    }),
    listRequests: new ListAccessRequests(access, requests, people),
    decide: new DecideAccessRequest(access, requests, roles, people, notifier, clock),
    cancel: new CancelAccessRequest(access, requests, clock),
  };
}

describe('invitations', () => {
  it('emails a link, describes it and attaches the account on acceptance', async () => {
    const context = await setup();
    const { organizationId } = context;
    const invited = await context.invite.execute({
      sessionToken: 'ada',
      organizationId,
      email: ' Bob@Example.com ',
      roleId: BUILT_IN_ROLE_IDS.admin,
    });
    expect(invited).toMatchObject({
      status: 'pending',
      organizationName: 'Acme',
      inviterName: 'Ada',
    });
    expect(context.notifier.invitations).toEqual([
      {
        to: 'bob@example.com',
        organizationName: 'Acme',
        inviterName: 'Ada',
        roleName: 'Admin',
        invitationUrl: 'https://app.example.com/invite?token=token-1',
        expiresInDays: 7,
      },
    ]);
    expect(
      (await context.mine.execute({ sessionToken: 'bob', page: FIRST_PAGE })).items.map(
        (view) => view.organizationName,
      ),
    ).toEqual(['Acme']);
    // The same address, not verified (a provider that did not vouch for it): nothing listed (#497).
    context.people.add('bob-unverified', {
      accountId: 'usr_bob_unverified',
      firstName: 'Bob',
      hasAccess: true,
      email: 'bob@example.com',
      emailVerified: false,
    });
    expect(
      (await context.mine.execute({ sessionToken: 'bob-unverified', page: FIRST_PAGE })).items,
    ).toEqual([]);

    const joined = await context.accept.execute({ sessionToken: 'bob', token: 'token-1' });
    expect(joined.role.id).toBe(BUILT_IN_ROLE_IDS.admin);
    expect((await context.inspect.execute({ token: 'token-1' })).status).toBe('accepted');
    await expect(context.accept.execute({ sessionToken: 'bob', token: 'token-1' })).rejects.toThrow(
      InvitationNotPendingError,
    );
    await expect(
      context.invite.execute({
        sessionToken: 'ada',
        organizationId,
        email: 'bob@example.com',
        roleId: BUILT_IN_ROLE_IDS.member,
      }),
    ).rejects.toThrow(AlreadyMemberError);
  });

  it('reissues a pending invitation instead of duplicating it', async () => {
    const context = await setup();
    const input = {
      sessionToken: 'ada',
      organizationId: context.organizationId,
      email: 'bob@example.com',
    };
    const first = await context.invite.execute({ ...input, roleId: BUILT_IN_ROLE_IDS.member });
    context.tick(EIGHT_DAYS_IN_MS);
    expect((await context.inspect.execute({ token: 'token-1' })).status).toBe('expired');
    const second = await context.invite.execute({ ...input, roleId: BUILT_IN_ROLE_IDS.admin });
    expect(second.invitation.id).toBe(first.invitation.id);
    expect(second).toMatchObject({
      status: 'pending',
      role: expect.objectContaining({ id: BUILT_IN_ROLE_IDS.admin }),
    });
    await expect(context.inspect.execute({ token: 'token-1' })).rejects.toThrow();
    expect(context.invitations.rows.size).toBe(1);
  });

  it('checks the inviter, the role and the configuration', async () => {
    const context = await setup();
    const { organizationId } = context;
    await context.invite.execute({
      sessionToken: 'ada',
      organizationId,
      email: 'bob@example.com',
      roleId: BUILT_IN_ROLE_IDS.admin,
    });
    await context.accept.execute({ sessionToken: 'bob', token: 'token-1' });
    await expect(
      context.invite.execute({
        sessionToken: 'bob',
        organizationId,
        email: 'x@example.com',
        roleId: BUILT_IN_ROLE_IDS.owner,
      }),
    ).rejects.toThrow(OwnerRequiredError);
    context.settings.state.invitationUrlTemplate = null;
    await expect(
      context.invite.execute({
        sessionToken: 'bob',
        organizationId,
        email: 'x@example.com',
        roleId: BUILT_IN_ROLE_IDS.member,
      }),
    ).rejects.toThrow(InvitationsNotConfiguredError);
  });

  it('only lets the invited address answer, and grants access when the instance allows it', async () => {
    const context = await setup();
    const { organizationId } = context;
    await context.invite.execute({
      sessionToken: 'ada',
      organizationId,
      email: 'eve@example.com',
      roleId: BUILT_IN_ROLE_IDS.member,
    });
    await expect(context.accept.execute({ sessionToken: 'bob', token: 'token-1' })).rejects.toThrow(
      InvitationEmailMismatchError,
    );
    context.settings.state.invitationsGrantAccess = false;
    await expect(context.accept.execute({ sessionToken: 'eve', token: 'token-1' })).rejects.toThrow(
      AccessPendingError,
    );
    context.settings.state.invitationsGrantAccess = true;
    await context.accept.execute({ sessionToken: 'eve', token: 'token-1' });
    expect(context.granter.granted).toEqual(['usr_eve']);
  });

  it('can be declined or revoked', async () => {
    const context = await setup();
    const { organizationId } = context;
    const input = { sessionToken: 'ada', organizationId, roleId: BUILT_IN_ROLE_IDS.member };
    await context.invite.execute({ ...input, email: 'bob@example.com' });
    await context.decline.execute({ sessionToken: 'bob', token: 'token-1' });
    expect((await context.inspect.execute({ token: 'token-1' })).status).toBe('declined');
    const revoked = await context.invite.execute({ ...input, email: 'carol@example.com' });
    await context.revoke.execute({
      sessionToken: 'ada',
      organizationId,
      invitationId: revoked.invitation.id,
    });
    expect((await context.inspect.execute({ token: 'token-2' })).status).toBe('revoked');
  });

  it('is accepted by its id by the person it was sent to, like with its link (#390)', async () => {
    const context = await setup();
    const { organizationId } = context;
    const invite = (email: string) =>
      context.invite.execute({
        sessionToken: 'ada',
        organizationId,
        email,
        roleId: BUILT_IN_ROLE_IDS.admin,
      });
    const { invitation } = await invite(' Bob@Example.com ');
    const [listed] = (await context.mine.execute({ sessionToken: 'bob', page: FIRST_PAGE })).items;
    expect(listed?.invitation.id).toBe(invitation.id);

    const joined = await context.acceptById.execute({
      sessionToken: 'bob',
      invitationId: invitation.id,
    });
    expect(joined.organization.id).toBe(organizationId);
    expect(joined.role.id).toBe(BUILT_IN_ROLE_IDS.admin);
    expect(await context.memberships.isMember(organizationId, 'usr_bob')).toBe(true);
    expect((await context.inspect.execute({ token: 'token-1' })).status).toBe('accepted');
    // Once accepted, by id or by link, it is no longer pending.
    await expect(
      context.acceptById.execute({ sessionToken: 'bob', invitationId: invitation.id }),
    ).rejects.toThrow(expect.objectContaining({ status: 'accepted' }));
    await expect(context.accept.execute({ sessionToken: 'bob', token: 'token-1' })).rejects.toThrow(
      InvitationNotPendingError,
    );

    // The link keeps working for the next one, and an id accepted by link is spent too.
    context.people.add('dan', {
      accountId: 'usr_dan',
      firstName: 'Dan',
      hasAccess: true,
      email: 'dan@example.com',
    });
    const second = await invite('dan@example.com');
    await context.accept.execute({ sessionToken: 'dan', token: 'token-2' });
    await expect(
      context.acceptById.execute({ sessionToken: 'dan', invitationId: second.invitation.id }),
    ).rejects.toThrow(InvitationNotPendingError);
  });

  it('refuses by id whoever it was not sent to, exactly like an unknown id', async () => {
    const context = await setup();
    const { organizationId } = context;
    const { invitation } = await context.invite.execute({
      sessionToken: 'ada',
      organizationId,
      email: 'bob@example.com',
      roleId: BUILT_IN_ROLE_IDS.member,
    });
    const accept = (sessionToken: string, invitationId = invitation.id) =>
      context.acceptById.execute({ sessionToken, invitationId });

    // Another account, a member who can invite included: not found, as an id that does not exist.
    const unknown = await failure(accept('bob', 'inv_unknown'));
    expect(unknown?.name).toBe('InvitationNotFoundError');
    expect(await failure(accept('eve'))).toEqual(unknown);
    expect(await failure(accept('ada'))).toEqual(unknown);
    await expect(accept('nobody')).rejects.toThrow('The session is invalid');

    // The same address, not verified: refused, whether or not the invitation exists.
    context.people.add('unverified', {
      accountId: 'usr_unverified',
      firstName: 'Bob',
      hasAccess: true,
      email: 'bob@example.com',
      emailVerified: false,
    });
    await expect(accept('unverified')).rejects.toThrow(EmailNotVerifiedError);
    await expect(accept('unverified', 'inv_unknown')).rejects.toThrow(EmailNotVerifiedError);
    expect(await context.memberships.isMember(organizationId, 'usr_unverified')).toBe(false);
    expect((await context.inspect.execute({ token: 'token-1' })).status).toBe('pending');

    // Revoked, then expired.
    await context.revoke.execute({
      sessionToken: 'ada',
      organizationId,
      invitationId: invitation.id,
    });
    await expect(accept('bob')).rejects.toThrow(expect.objectContaining({ status: 'revoked' }));
    const again = await context.invite.execute({
      sessionToken: 'ada',
      organizationId,
      email: 'bob@example.com',
      roleId: BUILT_IN_ROLE_IDS.member,
    });
    context.tick(EIGHT_DAYS_IN_MS);
    await expect(accept('bob', again.invitation.id)).rejects.toThrow(
      expect.objectContaining({ status: 'expired' }),
    );
    expect(await context.memberships.isMember(organizationId, 'usr_bob')).toBe(false);
    expect(await failure(accept('bob', 'inv_unknown'))).toEqual(unknown);
  });

  it('declined by link, it is no longer accepted by id; the waitlist rule is the same', async () => {
    const context = await setup();
    const { organizationId } = context;
    const invite = (email: string) =>
      context.invite.execute({
        sessionToken: 'ada',
        organizationId,
        email,
        roleId: BUILT_IN_ROLE_IDS.member,
      });
    const declined = await invite('bob@example.com');
    await context.decline.execute({ sessionToken: 'bob', token: 'token-1' });
    await expect(
      context.acceptById.execute({ sessionToken: 'bob', invitationId: declined.invitation.id }),
    ).rejects.toThrow(expect.objectContaining({ status: 'declined' }));

    // Eve is on the waitlist.
    const waiting = await invite('eve@example.com');
    const accept = () =>
      context.acceptById.execute({ sessionToken: 'eve', invitationId: waiting.invitation.id });
    context.settings.state.invitationsGrantAccess = false;
    await expect(accept()).rejects.toThrow(AccessPendingError);
    context.settings.state.invitationsGrantAccess = true;
    await accept();
    expect(context.granter.granted).toEqual(['usr_eve']);
  });
});

describe('access requests', () => {
  it('notifies members who can invite, then the requester of the decision', async () => {
    const context = await setup();
    const { organizationId } = context;
    const first = await context.requestAccess.execute({
      sessionToken: 'bob',
      organizationId,
      message: ' Hi ',
    });
    expect(first.created).toBe(true);
    expect(first.request.toState().message).toBe('Hi');
    const again = await context.requestAccess.execute({ sessionToken: 'bob', organizationId });
    expect(again).toMatchObject({ created: false });
    expect(again.request.id).toBe(first.request.id);
    expect(context.notifier.accessRequests).toEqual([
      expect.objectContaining({
        to: 'ada@example.com',
        requesterName: 'Bob',
        requesterEmail: 'bob@example.com',
        message: 'Hi',
        reviewUrl: `https://app.example.com/o/${organizationId}/requests/${first.request.id}`,
      }),
    ]);
    const [pending] = (
      await context.listRequests.execute({ sessionToken: 'ada', organizationId, page: FIRST_PAGE })
    ).items;
    expect(pending?.profile?.firstName).toBe('Bob');

    const decision = { sessionToken: 'ada', organizationId, requestId: first.request.id };
    await context.decide.accept({ ...decision, roleId: BUILT_IN_ROLE_IDS.member });
    expect(await context.memberships.isMember(organizationId, 'usr_bob')).toBe(true);
    expect(context.notifier.decisions).toEqual([
      { to: 'bob@example.com', locale: 'fr', organizationName: 'Acme', accepted: true },
    ]);
    await expect(context.decide.refuse(decision)).rejects.toThrow(AccessRequestNotPendingError);
    await expect(
      context.requestAccess.execute({ sessionToken: 'bob', organizationId }),
    ).rejects.toThrow(AlreadyMemberError);
    await expect(
      context.listRequests.execute({ sessionToken: 'bob', organizationId, page: FIRST_PAGE }),
    ).rejects.toThrow(PermissionDeniedError);
  });

  it('can be refused or cancelled, and requires configuration and access', async () => {
    const context = await setup();
    const { organizationId } = context;
    const refused = await context.requestAccess.execute({ sessionToken: 'bob', organizationId });
    await context.decide.refuse({
      sessionToken: 'ada',
      organizationId,
      requestId: refused.request.id,
    });
    expect(context.notifier.decisions.at(-1)?.accepted).toBe(false);
    const cancelled = await context.requestAccess.execute({ sessionToken: 'bob', organizationId });
    expect(cancelled.created).toBe(true);
    await context.cancel.execute({
      sessionToken: 'bob',
      organizationId,
      requestId: cancelled.request.id,
    });
    expect(context.requests.rows.get(cancelled.request.id)?.status).toBe('cancelled');

    await expect(
      context.requestAccess.execute({ sessionToken: 'eve', organizationId }),
    ).rejects.toThrow(AccessPendingError);
    context.settings.state.accessRequestUrlTemplate = null;
    await expect(
      context.requestAccess.execute({ sessionToken: 'bob', organizationId }),
    ).rejects.toThrow(AccessRequestsNotConfiguredError);
  });
});

describe('personal organizations', () => {
  it('take no member: inviting needs a conversion, access requests see nothing', async () => {
    const context = await setup();
    context.settings.state.personalOrganizationEnabled = true;
    const { organization } = await context.create.execute({
      sessionToken: 'ada',
      kind: 'PERSONAL',
    });
    await expect(
      context.invite.execute({
        sessionToken: 'ada',
        organizationId: organization.id,
        email: 'bob@example.com',
        roleId: BUILT_IN_ROLE_IDS.member,
      }),
    ).rejects.toThrow(OrganizationConversionRequiredError);
    expect(context.notifier.invitations).toEqual([]);
    await expect(
      context.requestAccess.execute({ sessionToken: 'bob', organizationId: organization.id }),
    ).rejects.toThrow(OrganizationNotFoundError);
  });
});

describe('ReadOrganizationDirectory', () => {
  it('reads an organization, its members and pending invitations without a person', async () => {
    const context = await setup();
    const { organizationId, directory } = context;
    await context.invite.execute({
      sessionToken: 'ada',
      organizationId,
      email: 'bob@example.com',
      roleId: BUILT_IN_ROLE_IDS.member,
    });

    expect((await directory.organization(organizationId)).toState()).toMatchObject({
      id: organizationId,
      name: 'Acme',
    });
    const members = (await directory.members(organizationId, FIRST_PAGE)).items;
    expect(
      members.map((member) => [member.membership.accountId, member.role.id, member.profile?.email]),
    ).toEqual([['usr_ada', BUILT_IN_ROLE_IDS.owner, 'ada@example.com']]);
    const pending = (await directory.pendingInvitations(organizationId, FIRST_PAGE)).items;
    expect(pending.map((view) => [view.invitation.email, view.status])).toEqual([
      ['bob@example.com', 'pending'],
    ]);
    // Past its expiry it is still listed, as expired.
    context.tick(EIGHT_DAYS_IN_MS);
    expect(
      (await directory.pendingInvitations(organizationId, FIRST_PAGE)).items.map(
        (view) => view.status,
      ),
    ).toEqual(['expired']);
  });

  it('finds neither an unknown nor a deleted organization', async () => {
    const { organizationId, directory, organizations } = await setup();
    for (const read of [
      () => directory.organization('org_unknown'),
      () => directory.members('org_unknown', FIRST_PAGE),
      () => directory.pendingInvitations('org_unknown', FIRST_PAGE),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(read()).rejects.toThrow(OrganizationNotFoundError);
    }
    const organization = await directory.organization(organizationId);
    organization.delete('usr_ada', start);
    await organizations.delete(organization);
    await expect(directory.organization(organizationId)).rejects.toThrow(OrganizationNotFoundError);
    await expect(directory.members(organizationId, FIRST_PAGE)).rejects.toThrow(
      OrganizationNotFoundError,
    );
    await expect(directory.pendingInvitations(organizationId, FIRST_PAGE)).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });
});
