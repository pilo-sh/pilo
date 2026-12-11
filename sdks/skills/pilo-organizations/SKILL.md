---
name: pilo-organizations
description: Integrates Pilo organizations into an application's backend with the Pilo SDKs (@pilo-sh/sdk, github.com/pilo-sh/pilo-go) - organizations, members, roles and permissions, invitations, the read-only directory a backend reads with its own key (organizations.read), and cursor pagination (limit, cursor, pageInfo.nextCursor). Use when writing team, workspace, membership, invitation or multi-tenant code that calls a Pilo instance, or when listing any Pilo collection page by page.
---

# Pilo organizations with the SDKs

An **organization** is the tenant of a Pilo application: a `PERSONAL` one per person, or a `TEAM` with members, each holding a role. Billing, credits and projects belong to organizations. These calls go through the published SDKs (`@pilo-sh/sdk` 0.6, `github.com/pilo-sh/pilo-go` v0.6.0), from the application's backend only.

## Ground rules

- Your backend calls Pilo with its secret key (`PILO_API_KEY`, never in a browser) and **acts for the signed-in person** by passing their session token (`sessionToken` / `pilo.WithSessionToken`). The key needs `users.act`.
- **Authorization is Pilo's**: never trust an organization id or a role sent by the browser to decide access. Pilo checks the person's membership and permissions on every call, and answers `404 ORGANIZATION_NOT_FOUND` for an organization they may not see, exactly as for one that does not exist.
- Decide what to show from `organization.permissions` (what the person may do there), not from the role's name: roles are instance data an admin can change.

## Organizations, members and roles

```ts
const as = { sessionToken };

const { items: organizations } = await pilo.organizations.list(as);
const team = await pilo.organizations.create({ kind: 'TEAM', name: 'Acme' }, as);
const current = await pilo.organizations.get(team.id, as); // current.permissions

const { items: members } = await pilo.organizations.listMembers(team.id, as);
const { items: roles } = await pilo.organizations.listRoles(team.id, as);

await pilo.organizations.changeMemberRole(team.id, membershipId, { roleId }, as);
await pilo.organizations.removeMember(team.id, membershipId, as); // or leave with one's own
await pilo.organizations.update(team.id, { name: 'Acme Inc' }, as);
```

```go
as := pilo.WithSessionToken(sessionToken)

organizations, err := client.Organizations.List(ctx, as)
team, err := client.Organizations.Create(ctx,
	pilo.OrganizationsCreateParams{Kind: pilo.Ptr("TEAM"), Name: pilo.Ptr("Acme")}, as)
members, err := client.Organizations.ListMembers(ctx, team.ID, as)
roles, err := client.Organizations.ListRoles(ctx, team.ID, as)
_, err = client.Organizations.ChangeMemberRole(ctx, team.ID, membershipID,
	pilo.OrganizationsChangeMemberRoleParams{RoleID: roleID}, as)
err = client.Organizations.RemoveMember(ctx, team.ID, membershipID, as)
```

Codes to handle: `ORGANIZATION_NOT_FOUND`, `FORBIDDEN` (missing permission), `OWNER_REQUIRED` (only owners give or take the owner role), `LAST_OWNER` (the last owner can neither leave nor be demoted), `ORGANIZATION_KIND_DISABLED`, `PERSONAL_ORGANIZATION_EXISTS`, `MEMBERSHIP_NOT_FOUND`, `ROLE_NOT_FOUND`, `ACCESS_PENDING` (the person is on the waitlist).

## Invitations

A member with `members.invite` invites an email address with a role; Pilo emails a link built from the instance's invitation URL template, valid 7 days. The link's token reaches **your** invitation page.

```ts
const invitation = await pilo.organizations.invite(organizationId, { email, roleId }, as);
await pilo.organizations.listInvitations(organizationId, as);
await pilo.organizations.revokeInvitation(organizationId, invitation.id, as);

// Your invitation page, before sign-in: what the link is about.
const pending = await pilo.invitations.inspect({ token });
// Signed in as the invited person:
await pilo.invitations.accept({ token }, as); // or pilo.invitations.decline({ token }, as)

// The invitations waiting for the signed-in person, accepted without the link:
const { items } = await pilo.invitations.list(as);
await pilo.invitations.acceptById(items[0]!.id, as);
```

```go
invitation, err := client.Organizations.Invite(ctx, organizationID,
	pilo.OrganizationsInviteParams{Email: email, RoleID: roleID}, as)
pending, err := client.Invitations.Inspect(ctx, pilo.InvitationsInspectParams{Token: token})
organization, err := client.Invitations.Accept(ctx, pilo.InvitationsAcceptParams{Token: token}, as)
```

Codes: `ALREADY_MEMBER`, `INVITATION_NOT_FOUND`, `INVITATION_NOT_PENDING`, `INVITATION_EMAIL_MISMATCH` (signed in as another address), `INVITATIONS_NOT_CONFIGURED` (no template yet: an admin sets it), `ORGANIZATION_CONVERSION_REQUIRED` (a `PERSONAL` organization must become a team first: `organizations.convertToTeam`), `EMAIL_NOT_VERIFIED` (accepting by id).

Treat the invitation token like a password: never log it, never put it in analytics.

## Reading without a person: the directory

A background job has no session. With a key holding **`organizations.read`**, your backend reads an organization, its members with their roles, its pending invitations, and an account's organizations: for example to resynchronize after a missed `member.removed` or `organization.deleted` webhook. Read only; it returns members' email addresses, so the key stays on a server.

```ts
const organization = await pilo.directory.getOrganization(organizationId); // 404 once deleted
const { items: members } = await pilo.directory.listMembers(organizationId);
const { items: pending } = await pilo.directory.listInvitations(organizationId);
const { items: memberships } = await pilo.directory.listAccountOrganizations(accountId);
```

```go
organization, err := client.Directory.GetOrganization(ctx, organizationID)
members, err := client.Directory.ListMembers(ctx, organizationID)
```

Use a separate key with only `organizations.read` for such a job: least privilege.

## Pagination

Every list answers at most 100 items and `pageInfo.nextCursor` (`null` on the last page). `limit` (1 to 100, default 100) and `cursor` are options of the call. A cursor is opaque: pass it back unchanged, to the same list. Only `nextCursor: null` ends a list (a page may hold fewer than `limit` items).

```ts
import { paginate } from '@pilo-sh/sdk';

const first = await pilo.organizations.listMembers(organizationId, { sessionToken, limit: 50 });
if (first.pageInfo.nextCursor !== null) {
  await pilo.organizations.listMembers(organizationId, {
    sessionToken,
    limit: 50,
    cursor: first.pageInfo.nextCursor,
  });
}

// Every item, one request per page as the loop advances.
for await (const member of paginate((page) => pilo.directory.listMembers(organizationId, page))) {
  // member.id, member.role…
}
```

```go
first, err := client.Organizations.ListMembers(ctx, organizationID, as, pilo.WithLimit(50))
if next := first.NextCursor(); next != nil {
	_, err = client.Organizations.ListMembers(ctx, organizationID, as,
		pilo.WithLimit(50), pilo.WithCursor(*next))
}

var members []pilo.Member
err = pilo.ForEachPage(func(page ...pilo.RequestOption) (*pilo.DirectoryListMembersResponse, error) {
	return client.Directory.ListMembers(ctx, organizationID, page...)
}, func(page *pilo.DirectoryListMembersResponse) error {
	members = append(members, page.Items...)
	return nil
})
```

A cursor that is not one answers `400 INVALID_REQUEST`.

## Keeping your data in sync

Pilo never writes into your systems: it sends signed events (see the `pilo-webhooks` skill). Members joining, changing role or leaving arrive as `member.joined`, `member.role_changed`, `member.removed`; a deleted organization as `organization.deleted`, with no `member.removed` after it: treat it as the end of every member's access. Read the current state with the directory when in doubt.
