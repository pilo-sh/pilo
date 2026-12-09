import { generateId } from '@pilo/ids';
import {
  ACTIVITY_ID_PREFIX,
  ACTIVITY_TYPES_BY_CATEGORY,
  OUTBOUND_EVENT_TYPES,
} from './organizations.constants.js';
import type {
  ActivityCategory,
  ActivityEntry,
  ActivityType,
  InvitationState,
  MemberJoinRoute,
  MembershipState,
  OrganizationState,
  ReportedEvent,
} from './organizations.types.js';

// The category that records a type, or null when the activity does not keep it (e.g. an
// expired checkout, which no organization saw).
export function activityCategoryOf(type: string): ActivityCategory | null {
  for (const [category, types] of Object.entries(ACTIVITY_TYPES_BY_CATEGORY)) {
    if ((types as readonly string[]).includes(type)) {
      return category as ActivityCategory;
    }
  }
  return null;
}

// The activity entry of a reported event, or null when it is not kept or names no organization.
export function activityEntryOf(event: ReportedEvent): ActivityEntry | null {
  const category = activityCategoryOf(event.type);
  const organizationId = event.data['organizationId'];
  if (category === null || typeof organizationId !== 'string') {
    return null;
  }
  return {
    id: generateId(ACTIVITY_ID_PREFIX, event.occurredAt.getTime()),
    organizationId,
    category,
    type: event.type as ActivityType,
    data: event.data,
    occurredAt: event.occurredAt,
  };
}

// Whether a reported event is also sent to the endpoints an admin registers (ADR-018 § 2).
export function isOutboundEvent(event: ReportedEvent): boolean {
  return (OUTBOUND_EVENT_TYPES as readonly string[]).includes(event.type);
}

// The members' events (ADR-021, ADR-018 § 2): ids only, never the email of an invitee.
// `actorAccountId` is the account whose action made the change, null when no member's did (an
// admin deleting an account).

function memberData(membership: MembershipState, actorAccountId: string | null) {
  return {
    organizationId: membership.organizationId,
    membershipId: membership.id,
    accountId: membership.accountId,
    roleId: membership.roleId,
    actorAccountId,
  };
}

// The actor is the member when they created the organization or accepted an invitation, the member
// who accepted their access request otherwise.
export function memberJoined(
  membership: MembershipState,
  via: MemberJoinRoute,
  actorAccountId: string | null = membership.accountId,
): ReportedEvent {
  return {
    type: 'member.joined',
    data: { ...memberData(membership, actorAccountId), via },
    occurredAt: membership.createdAt,
  };
}

// Nothing when the role did not change.
export function memberRoleChanged(
  before: MembershipState,
  after: MembershipState,
  actorAccountId: string | null,
): ReportedEvent[] {
  return before.roleId === after.roleId
    ? []
    : [
        {
          type: 'member.role_changed',
          data: { ...memberData(after, actorAccountId), previousRoleId: before.roleId },
          occurredAt: after.updatedAt,
        },
      ];
}

export function memberRemoved(
  membership: MembershipState,
  actorAccountId: string | null,
  now: Date,
): ReportedEvent {
  return {
    type: 'member.removed',
    data: memberData(membership, actorAccountId),
    occurredAt: now,
  };
}

// The organization is gone for every member (logical deletion): its memberships are kept, so no
// `member.removed` follows. Nothing when it is not deleted.
export function organizationDeleted(organization: OrganizationState): ReportedEvent[] {
  return organization.deletedAt === null
    ? []
    : [
        {
          type: 'organization.deleted',
          data: { organizationId: organization.id, actorAccountId: organization.deletedBy },
          occurredAt: organization.deletedAt,
        },
      ];
}

export function invitationSent(invitation: InvitationState): ReportedEvent {
  return {
    type: 'invitation.sent',
    data: {
      organizationId: invitation.organizationId,
      invitationId: invitation.id,
      roleId: invitation.roleId,
      invitedBy: invitation.invitedBy,
    },
    occurredAt: invitation.createdAt,
  };
}
