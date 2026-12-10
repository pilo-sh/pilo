import { describe, expect, it } from 'vitest';
import {
  AccessPendingError,
  AccessRequestNotPendingError,
  AccessRequestsNotConfiguredError,
  AlreadyHasAccessError,
  AlreadyProjectMemberError,
  InvitationEmailMismatchError,
  InvitationNotPendingError,
  InvitationsNotConfiguredError,
  OrganizationConversionRequiredError,
  ProjectNotFoundError,
} from '../domain/errors.js';
import { AcceptProjectAccessRequest } from './accept-project-access-request.js';
import { AcceptProjectInvitation } from './accept-project-invitation.js';
import { CancelProjectAccessRequest } from './cancel-project-access-request.js';
import { CreateProject } from './create-project.js';
import { DeclineProjectInvitation } from './decline-project-invitation.js';
import { InspectProjectInvitation } from './inspect-project-invitation.js';
import { InviteToProject } from './invite-to-project.js';
import { ListMyProjectInvitations } from './list-my-project-invitations.js';
import { ListProjectAccessRequests } from './list-project-access-requests.js';
import { ProjectAccess } from './project-access.js';
import { ProjectInvitationViews } from './project-invitation-views.js';
import { RefuseProjectAccessRequest } from './refuse-project-access-request.js';
import { RequestProjectAccess } from './request-project-access.js';
import { RevokeProjectInvitation } from './revoke-project-invitation.js';
import { ORGANIZATION_ROLES, PROJECT_ROLES } from './testing.constants.js';
import {
  CountingRateLimiter,
  InMemoryOrganizationDirectory,
  InMemoryPeople,
  InMemoryPins,
  InMemoryProjectAccessRequests,
  InMemoryProjectInvitations,
  InMemoryProjectMembers,
  InMemoryProjects,
  InMemoryProjectSettings,
  RecordingAccessGranter,
  RecordingNotifier,
  SequentialTokens,
} from './testing.js';

// The first page of a list, as the API asks it by default.
const FIRST_PAGE = { limit: 100 };

const now = new Date('2026-10-05T10:00:00Z');
const clock = () => now;

async function setup() {
  const people = new InMemoryPeople();
  for (const [token, accountId] of [
    ['ada', 'usr_ada'],
    ['bob', 'usr_bob'],
    ['gus', 'usr_gus'],
  ]) {
    people.add(token!, accountId!);
  }
  people.add('wes', 'usr_wes', false);
  const organizations = new InMemoryOrganizationDirectory();
  organizations.names.set('org_1', 'Agency');
  organizations.addMember('org_1', 'usr_ada', ORGANIZATION_ROLES.owner);
  organizations.addMember('org_1', 'usr_bob', ORGANIZATION_ROLES.member);
  const members = new InMemoryProjectMembers();
  const projects = new InMemoryProjects(members, new InMemoryPins());
  const settings = new InMemoryProjectSettings();
  settings.state.defaultVisibility = 'restricted';
  settings.state.invitationUrlTemplate = 'https://app.example.com/p/invite?token={token}';
  settings.state.accessRequestUrlTemplate =
    'https://app.example.com/p/{projectId}/requests/{requestId}';
  const invitations = new InMemoryProjectInvitations(members);
  const requests = new InMemoryProjectAccessRequests(members);
  const tokens = new SequentialTokens();
  const notifier = new RecordingNotifier();
  const granter = new RecordingAccessGranter(people);
  const access = new ProjectAccess(people, projects, organizations);
  const views = new ProjectInvitationViews(projects, organizations, people);
  const created = await new CreateProject(access, projects, settings, organizations, clock).execute(
    {
      sessionToken: 'ada',
      organizationId: 'org_1',
      name: 'Client site',
    },
  );
  return {
    projectId: created.project.id,
    organizations,
    settings,
    members,
    requests,
    notifier,
    granter,
    access,
    invite: new InviteToProject({
      access,
      projects,
      invitations,
      organizations,
      settings,
      accounts: people,
      tokens,
      notifier,
      rateLimiter: new CountingRateLimiter(),
      views,
      clock,
    }),
    revoke: new RevokeProjectInvitation(access, invitations, clock),
    inspect: new InspectProjectInvitation(invitations, tokens, views, clock),
    accept: new AcceptProjectInvitation(access, invitations, tokens, settings, granter, clock),
    decline: new DeclineProjectInvitation(access, invitations, tokens, clock),
    mine: new ListMyProjectInvitations(access, invitations, views, clock),
    request: new RequestProjectAccess({
      access,
      projects,
      members,
      requests,
      organizations,
      settings,
      accounts: people,
      notifier,
      rateLimiter: new CountingRateLimiter(),
      clock,
    }),
    listRequests: new ListProjectAccessRequests(access, requests, people),
    acceptRequest: new AcceptProjectAccessRequest(
      access,
      requests,
      organizations,
      people,
      notifier,
      clock,
    ),
    refuseRequest: new RefuseProjectAccessRequest(access, requests, people, notifier, clock),
    cancel: new CancelProjectAccessRequest(access, requests, clock),
  };
}

describe('project invitations', () => {
  it('invites a guest from outside the organization', async () => {
    const context = await setup();
    const { projectId } = context;
    const invited = await context.invite.execute({
      sessionToken: 'ada',
      projectId,
      email: 'Gus@Example.com',
      roleId: PROJECT_ROLES.viewer.id,
    });
    expect(invited).toMatchObject({
      status: 'pending',
      projectName: 'Client site',
      organizationName: 'Agency',
      inviterName: 'Ada',
    });
    expect(context.notifier.invitations).toEqual([
      {
        to: 'gus@example.com',
        projectName: 'Client site',
        organizationName: 'Agency',
        inviterName: 'Ada',
        roleName: 'Viewer',
        invitationUrl: 'https://app.example.com/p/invite?token=token-1',
        expiresInDays: 7,
      },
    ]);
    expect(
      (await context.mine.execute({ sessionToken: 'gus', page: FIRST_PAGE })).items,
    ).toHaveLength(1);
    await expect(context.accept.execute({ sessionToken: 'bob', token: 'token-1' })).rejects.toThrow(
      InvitationEmailMismatchError,
    );
    const joined = await context.accept.execute({ sessionToken: 'gus', token: 'token-1' });
    expect(joined.permissions).toEqual(['project.view']);
    expect((await context.inspect.execute({ token: 'token-1' })).status).toBe('accepted');
    await expect(context.accept.execute({ sessionToken: 'gus', token: 'token-1' })).rejects.toThrow(
      InvitationNotPendingError,
    );
    await expect(
      context.invite.execute({
        sessionToken: 'ada',
        projectId,
        email: 'gus@example.com',
        roleId: PROJECT_ROLES.viewer.id,
      }),
    ).rejects.toThrow(AlreadyProjectMemberError);
  });

  it('reissues pending invitations, can be declined or revoked, and needs configuration', async () => {
    const context = await setup();
    const { projectId } = context;
    const input = { sessionToken: 'ada', projectId, email: 'gus@example.com' };
    const first = await context.invite.execute({ ...input, roleId: PROJECT_ROLES.viewer.id });
    const second = await context.invite.execute({ ...input, roleId: PROJECT_ROLES.editor.id });
    expect(second.invitation.id).toBe(first.invitation.id);
    await expect(context.inspect.execute({ token: 'token-1' })).rejects.toThrow();
    await context.decline.execute({ sessionToken: 'gus', token: 'token-2' });
    expect((await context.inspect.execute({ token: 'token-2' })).status).toBe('declined');

    const revoked = await context.invite.execute({
      ...input,
      email: 'zoe@example.com',
      roleId: PROJECT_ROLES.viewer.id,
    });
    await context.revoke.execute({
      sessionToken: 'ada',
      projectId,
      invitationId: revoked.invitation.id,
    });
    expect((await context.inspect.execute({ token: 'token-3' })).status).toBe('revoked');

    context.settings.state.invitationUrlTemplate = null;
    await expect(
      context.invite.execute({ ...input, roleId: PROJECT_ROLES.viewer.id }),
    ).rejects.toThrow(InvitationsNotConfiguredError);
  });

  it('grants access to waitlisted invitees when the instance allows it', async () => {
    const context = await setup();
    await context.invite.execute({
      sessionToken: 'ada',
      projectId: context.projectId,
      email: 'wes@example.com',
      roleId: PROJECT_ROLES.viewer.id,
    });
    context.settings.state.invitationsGrantAccess = false;
    await expect(context.accept.execute({ sessionToken: 'wes', token: 'token-1' })).rejects.toThrow(
      AccessPendingError,
    );
    context.settings.state.invitationsGrantAccess = true;
    await context.accept.execute({ sessionToken: 'wes', token: 'token-1' });
    expect(context.granter.granted).toEqual(['usr_wes']);
  });
});

describe('projects of a personal organization', () => {
  it('are shared only once the organization becomes a team', async () => {
    const context = await setup();
    const { projectId } = context;
    // The organization is PERSONAL: no name, not shareable.
    context.organizations.names.set('org_1', null);
    expect((await context.access.project('ada', projectId)).organizationName).toBeNull();
    await expect(
      context.invite.execute({
        sessionToken: 'ada',
        projectId,
        email: 'gus@example.com',
        roleId: PROJECT_ROLES.viewer.id,
      }),
    ).rejects.toThrow(OrganizationConversionRequiredError);
    await expect(context.request.execute({ sessionToken: 'bob', projectId })).rejects.toThrow(
      ProjectNotFoundError,
    );
    expect(context.notifier.invitations).toEqual([]);
  });
});

describe('project access requests', () => {
  it('lets a member ask for a restricted project and emails who can share it', async () => {
    const context = await setup();
    const { projectId } = context;
    const asked = await context.request.execute({ sessionToken: 'bob', projectId, message: 'Hi' });
    expect(asked.created).toBe(true);
    expect((await context.request.execute({ sessionToken: 'bob', projectId })).created).toBe(false);
    expect(context.notifier.accessRequests).toEqual([
      expect.objectContaining({
        to: 'ada@example.com',
        projectName: 'Client site',
        requesterName: 'Bob',
        reviewUrl: `https://app.example.com/p/${projectId}/requests/${asked.request.id}`,
      }),
    ]);
    await expect(
      context.listRequests.execute({ sessionToken: 'bob', projectId, page: FIRST_PAGE }),
    ).rejects.toThrow();
    expect(
      (await context.listRequests.execute({ sessionToken: 'ada', projectId, page: FIRST_PAGE }))
        .items,
    ).toHaveLength(1);

    const decision = { sessionToken: 'ada', projectId, requestId: asked.request.id };
    await context.acceptRequest.execute({ ...decision, roleId: PROJECT_ROLES.viewer.id });
    expect((await context.access.project('bob', projectId)).permissions).toEqual([
      'project.edit',
      'project.view',
    ]);
    expect(context.notifier.decisions).toEqual([
      { to: 'bob@example.com', locale: 'fr', projectName: 'Client site', accepted: true },
    ]);
    await expect(context.refuseRequest.execute(decision)).rejects.toThrow(
      AccessRequestNotPendingError,
    );
    await expect(context.request.execute({ sessionToken: 'bob', projectId })).rejects.toThrow(
      AlreadyHasAccessError,
    );
  });

  it('can be refused or cancelled, and needs configuration', async () => {
    const context = await setup();
    const { projectId } = context;
    const refused = await context.request.execute({ sessionToken: 'gus', projectId });
    await expect(
      context.refuseRequest.execute({
        sessionToken: 'bob',
        projectId,
        requestId: refused.request.id,
      }),
    ).rejects.toThrow();
    await context.refuseRequest.execute({
      sessionToken: 'ada',
      projectId,
      requestId: refused.request.id,
    });
    expect(context.notifier.decisions.at(-1)?.accepted).toBe(false);
    const cancelled = await context.request.execute({ sessionToken: 'gus', projectId });
    await context.cancel.execute({
      sessionToken: 'gus',
      projectId,
      requestId: cancelled.request.id,
    });
    expect(context.requests.rows.get(cancelled.request.id)?.status).toBe('cancelled');

    context.settings.state.accessRequestUrlTemplate = null;
    await expect(context.request.execute({ sessionToken: 'gus', projectId })).rejects.toThrow(
      AccessRequestsNotConfiguredError,
    );
    await expect(
      context.invite.execute({
        sessionToken: 'bob',
        projectId,
        email: 'x@example.com',
        roleId: PROJECT_ROLES.viewer.id,
      }),
    ).rejects.toThrow(ProjectNotFoundError);
  });
});
