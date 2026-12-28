import { STUB_INVITATION_TTL_MS, STUB_NOW } from './backends.constants';
import type {
  Backends,
  StubAnswer,
  StubApplication,
  StubDeveloper,
  StubInvitation,
  StubWorkspace,
  StubWorkspaceRole,
} from './backends.types';

// The stub's workspaces, members and invitations (docs/CONSOLE_PLATFORM.md → Workspaces), with the
// platform's rights: an owner does everything, an admin anything but touch an owner, a developer
// only reads the members.

function answer(status: number, body?: unknown): StubAnswer {
  return body === undefined ? { status } : { status, body };
}

function refusal(status: number, code: string): StubAnswer {
  return answer(status, { code, message: code });
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isRole(value: unknown): value is StubWorkspaceRole {
  return value === 'owner' || value === 'admin' || value === 'developer';
}

// Each developer's own workspace, which they own.
export function personalWorkspace(developer: StubDeveloper): StubWorkspace {
  return {
    id: `ws_${developer.id}`,
    slug: `ws-${developer.id.replace('_', '-')}`,
    name: `${developer.firstName}’s workspace`,
    createdAt: STUB_NOW,
    members: [{ developer: developer.id, role: 'owner', joinedAt: STUB_NOW }],
    invitations: [],
  };
}

export function roleIn(workspace: StubWorkspace | undefined, developer: string) {
  return workspace?.members.find((one) => one.developer === developer)?.role;
}

// A developer's role in an application: its own, or their workspace's.
export function applicationRole(
  backends: Backends,
  application: StubApplication,
  developer: string,
): StubWorkspaceRole | undefined {
  if (application.owner === developer) return 'owner';
  if (application.admins.includes(developer)) return 'admin';
  return roleIn(
    backends.workspaces.find((one) => one.id === application.workspace),
    developer,
  );
}

function workspaceView(workspace: StubWorkspace, developer: string) {
  const { id, slug, name, createdAt } = workspace;
  return { id, slug, name, createdAt, role: roleIn(workspace, developer) };
}

function invitationView(backends: Backends, invitation: StubInvitation) {
  const inviter = backends.developers.find((one) => one.id === invitation.invitedBy);
  const { id, email, role, createdAt, expiresAt } = invitation;
  return {
    id,
    email,
    role,
    createdAt,
    expiresAt,
    invitedBy: inviter ? { name: inviter.firstName || null, email: inviter.email } : null,
  };
}

// Whether `actor` may change or remove a member with `target`'s role, or give that role.
function reaches(actor: StubWorkspaceRole | undefined, target: StubWorkspaceRole): boolean {
  return actor === 'owner' || (actor === 'admin' && target !== 'owner');
}

function lastOwner(workspace: StubWorkspace, developer: string): boolean {
  const owners = workspace.members.filter((one) => one.role === 'owner');
  return owners.length === 1 && owners[0]?.developer === developer;
}

function newInvitation(
  backends: Backends,
  fields: Pick<StubInvitation, 'email' | 'role' | 'invitedBy'>,
): StubInvitation {
  backends.invitationCount += 1;
  const n = backends.invitationCount;
  return {
    id: `inv_${n}`,
    token: `invite-${n}`,
    createdAt: STUB_NOW,
    expiresAt: new Date(Date.parse(STUB_NOW) + STUB_INVITATION_TTL_MS).toISOString(),
    ...fields,
  };
}

function join(workspace: StubWorkspace, developer: StubDeveloper, invitation: StubInvitation) {
  workspace.invitations.splice(workspace.invitations.indexOf(invitation), 1);
  workspace.members.push({ developer: developer.id, role: invitation.role, joinedAt: STUB_NOW });
}

function withToken(backends: Backends, token: unknown) {
  for (const workspace of backends.workspaces) {
    const invitation = workspace.invitations.find((one) => one.token === token);
    if (invitation) return { workspace, invitation };
  }
  return undefined;
}

// The routes an emailed link opens (`inspect` without a session) and those of the invitations
// for the developer's own address. Undefined for any other route.
export function invitationAnswer(
  backends: Backends,
  developer: StubDeveloper | null,
  route: string,
  body: Record<string, unknown>,
): StubAnswer | undefined {
  if (route === 'POST /invitations/inspect') {
    const found = withToken(backends, body['token']);
    if (!found) return refusal(410, 'invitation_expired');
    const { workspace, invitation } = found;
    return answer(200, {
      workspaceName: workspace.name,
      role: invitation.role,
      email: invitation.email,
      expiresAt: invitation.expiresAt,
      accountExists: backends.developers.some(
        (one) => one.email.toLowerCase() === invitation.email.toLowerCase(),
      ),
    });
  }
  const byToken = /^POST \/invitations\/(accept|decline)$/.exec(route);
  const byId = /^POST \/invitations\/([^/]+)\/(accept|decline)$/.exec(route);
  if (route !== 'GET /invitations' && !byToken && !byId) return undefined;
  if (!developer) return refusal(401, 'unauthenticated');
  const mine = (invitation: StubInvitation) =>
    invitation.email.toLowerCase() === developer.email.toLowerCase();
  if (route === 'GET /invitations') {
    return answer(200, {
      items: backends.workspaces.flatMap((workspace) =>
        workspace.invitations.filter(mine).map((invitation) => {
          const { id, role, expiresAt, invitedBy } = invitationView(backends, invitation);
          return { id, role, expiresAt, invitedBy, workspaceName: workspace.name };
        }),
      ),
    });
  }
  let found: { workspace: StubWorkspace; invitation: StubInvitation } | undefined;
  if (byToken) {
    found = withToken(backends, body['token']);
    if (!found) return refusal(410, 'invitation_expired');
    if (!mine(found.invitation)) return refusal(403, 'email_mismatch');
  } else {
    const id = decodeURIComponent(byId?.[1] ?? '');
    for (const workspace of backends.workspaces) {
      const invitation = workspace.invitations.find((one) => one.id === id && mine(one));
      if (invitation) found = { workspace, invitation };
    }
    if (!found) return refusal(404, 'not_found');
  }
  const { workspace, invitation } = found;
  const action = byToken?.[1] ?? byId?.[2];
  if (action === 'decline') {
    workspace.invitations.splice(workspace.invitations.indexOf(invitation), 1);
    return answer(204);
  }
  if (roleIn(workspace, developer.id)) return refusal(409, 'already_member');
  join(workspace, developer, invitation);
  return answer(200, { workspace: workspaceView(workspace, developer.id) });
}

// The routes under /workspaces, for the developer signed in. Undefined for any other route.
export function workspaceAnswer(
  backends: Backends,
  developer: StubDeveloper,
  route: string,
  body: Record<string, unknown>,
): StubAnswer | undefined {
  const [path = '', query = ''] = route.split('?');
  if (path === 'GET /workspaces') {
    return answer(200, {
      items: backends.workspaces
        .filter((one) => roleIn(one, developer.id))
        .map((one) => workspaceView(one, developer.id)),
    });
  }
  if (path === 'POST /workspaces') {
    const name = text(body['name']).trim();
    if (!name) return refusal(422, 'invalid');
    const workspace: StubWorkspace = {
      ...personalWorkspace(developer),
      id: `ws_${backends.workspaces.length + 1}`,
      slug: `ws-${backends.workspaces.length + 1}`,
      name,
    };
    backends.workspaces.push(workspace);
    return answer(201, workspaceView(workspace, developer.id));
  }
  const match =
    /^(GET|POST|PATCH|DELETE) \/workspaces\/([^/]+)(?:\/(members|invitations)(?:\/([^/]+)(\/resend)?)?)?$/.exec(
      path,
    );
  if (!match) return undefined;
  const [, method, id, kind, target, resend] = match;
  const workspace = backends.workspaces.find((one) => one.id === decodeURIComponent(id ?? ''));
  const role = roleIn(workspace, developer.id);
  if (!workspace || !role) return refusal(404, 'not_found');
  const targetId = decodeURIComponent(target ?? '');

  if (!kind) {
    if (method !== 'PATCH') return undefined;
    if (role !== 'owner') return refusal(403, 'forbidden');
    const name = text(body['name']).trim();
    if (!name) return refusal(422, 'invalid');
    workspace.name = name;
    return answer(200, workspaceView(workspace, developer.id));
  }

  if (kind === 'members') {
    if (method === 'GET' && !target) {
      const limit = Number(new URLSearchParams(query).get('limit') ?? 50);
      const start = Number(new URLSearchParams(query).get('cursor') ?? 0);
      const page = workspace.members.slice(start, start + limit);
      const next = start + limit < workspace.members.length ? String(start + limit) : null;
      return answer(200, {
        items: page.map((member) => {
          const who = backends.developers.find((one) => one.id === member.developer);
          return {
            id: member.developer,
            name: who?.firstName || null,
            email: who?.email ?? '',
            role: member.role,
            joinedAt: member.joinedAt,
            self: member.developer === developer.id,
          };
        }),
        pageInfo: { nextCursor: next },
      });
    }
    const member = workspace.members.find((one) => one.developer === targetId);
    if (!member) return refusal(404, 'not_found');
    const self = member.developer === developer.id;
    if (method === 'DELETE') {
      if (!self && !reaches(role, member.role)) return refusal(403, 'forbidden');
      if (lastOwner(workspace, member.developer)) return refusal(409, 'last_owner');
      workspace.members.splice(workspace.members.indexOf(member), 1);
      return answer(204);
    }
    if (method === 'PATCH') {
      const next = body['role'];
      if (!isRole(next)) return refusal(422, 'invalid');
      if (!reaches(role, member.role) || !reaches(role, next)) return refusal(403, 'forbidden');
      if (next !== 'owner' && lastOwner(workspace, member.developer)) {
        return refusal(409, 'last_owner');
      }
      member.role = next;
      const who = backends.developers.find((one) => one.id === member.developer);
      return answer(200, {
        id: member.developer,
        name: who?.firstName || null,
        email: who?.email ?? '',
        role: member.role,
        joinedAt: member.joinedAt,
        self,
      });
    }
    return undefined;
  }

  // Invitations: an owner's or an admin's.
  if (role === 'developer') return refusal(403, 'forbidden');
  if (method === 'GET' && !target) {
    return answer(200, {
      items: workspace.invitations.map((one) => invitationView(backends, one)),
    });
  }
  if (method === 'POST' && !target) {
    const email = text(body['email']).trim();
    const invited = body['role'];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !isRole(invited)) {
      return refusal(422, 'invalid');
    }
    if (!reaches(role, invited)) return refusal(403, 'forbidden');
    const same = (other: string) => other.toLowerCase() === email.toLowerCase();
    const member = workspace.members.some((one) =>
      backends.developers.some((who) => who.id === one.developer && same(who.email)),
    );
    if (member) return refusal(409, 'already_member');
    if (workspace.invitations.some((one) => same(one.email))) {
      return refusal(409, 'invitation_pending');
    }
    const invitation = newInvitation(backends, { email, role: invited, invitedBy: developer.id });
    workspace.invitations.push(invitation);
    return answer(201, invitationView(backends, invitation));
  }
  const invitation = workspace.invitations.find((one) => one.id === targetId);
  if (!invitation) return refusal(404, 'not_found');
  if (!reaches(role, invitation.role)) return refusal(403, 'forbidden');
  if (method === 'DELETE' && !resend) {
    workspace.invitations.splice(workspace.invitations.indexOf(invitation), 1);
    return answer(204);
  }
  if (method === 'POST' && resend) {
    // A new link, and a new id: the console keeps the answer's.
    const renewed = newInvitation(backends, {
      email: invitation.email,
      role: invitation.role,
      invitedBy: invitation.invitedBy,
    });
    workspace.invitations.splice(workspace.invitations.indexOf(invitation), 1, renewed);
    return answer(200, invitationView(backends, renewed));
  }
  return undefined;
}
