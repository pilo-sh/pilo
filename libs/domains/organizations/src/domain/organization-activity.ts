import { generateId } from '@pilo/ids';
import { ACTIVITY_ID_PREFIX, ACTIVITY_TYPES_BY_CATEGORY } from './organizations.constants.js';
import type {
  ActivityCategory,
  ActivityEntry,
  ActivityType,
  InvitationState,
  MemberJoinRoute,
  MembershipState,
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

// The members' events (ADR-021): ids only, never the email of an invitee.

function memberData(membership: MembershipState) {
  return {
    organizationId: membership.organizationId,
    membershipId: membership.id,
    accountId: membership.accountId,
    roleId: membership.roleId,
  };
}

export function memberJoined(membership: MembershipState, via: MemberJoinRoute): ReportedEvent {
  return {
    type: 'member.joined',
    data: { ...memberData(membership), via },
    occurredAt: membership.createdAt,
  };
}

// Nothing when the role did not change.
export function memberRoleChanged(
  before: MembershipState,
  after: MembershipState,
): ReportedEvent[] {
  return before.roleId === after.roleId
    ? []
    : [
        {
          type: 'member.role_changed',
          data: { ...memberData(after), previousRoleId: before.roleId },
          occurredAt: after.updatedAt,
        },
      ];
}

export function memberRemoved(membership: MembershipState, now: Date): ReportedEvent {
  return { type: 'member.removed', data: memberData(membership), occurredAt: now };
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
