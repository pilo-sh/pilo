export const ORGANIZATION_ID_PREFIX = 'org';
export const MEMBERSHIP_ID_PREFIX = 'mem';
export const ROLE_ID_PREFIX = 'rol';

export const ROLE_SCOPES = ['organization', 'project'] as const;

// PERSONAL: one person's own space, without a visible name; TEAM: several members, named.
export const ORGANIZATION_KINDS = ['PERSONAL', 'TEAM'] as const;

// Permissions Pilo enforces itself. Organization roles may also hold project permissions:
// they then apply to every project of the organization the member can see.
export const ORGANIZATION_PERMISSIONS = [
  'organization.update',
  'organization.delete',
  'members.invite',
  'members.manage',
  'billing.manage',
  'projects.create',
  'projects.view_all',
] as const;
export const PROJECT_PERMISSIONS = [
  'project.view',
  'project.edit',
  'project.delete',
  'project.share',
] as const;

// Permissions of the customer's own product (e.g. `studio:apps.publish`): stored and returned
// by Pilo, enforced by the customer's backend.
export const CUSTOM_PERMISSION_PATTERN = /^[a-z][a-z0-9-]{0,30}:[a-z][a-z0-9._-]{0,63}$/;
export const MAX_ROLE_PERMISSIONS = 100;

// Built-in roles seeded in every instance (migration). `owner` always holds every permission
// and cannot be changed; the others can be renamed and adjusted, not deleted.
export const BUILT_IN_ROLE_KEYS = ['owner', 'admin', 'member', 'editor', 'viewer'] as const;
export const OWNER_ROLE_KEY = 'owner';
export const BUILT_IN_ROLE_IDS = {
  owner: 'rol_builtin_owner',
  admin: 'rol_builtin_admin',
  member: 'rol_builtin_member',
  editor: 'rol_builtin_editor',
  viewer: 'rol_builtin_viewer',
} as const;

export const ROLE_NAME_MAX_LENGTH = 50;
export const ORGANIZATION_NAME_MAX_LENGTH = 100;
// Default name of organizations created automatically; `{firstName}` is replaced.
export const FIRST_NAME_PLACEHOLDER = '{firstName}';
export const DEFAULT_ORGANIZATION_NAME_TEMPLATE = '{firstName}';

// Seeded by migration 0007 (checked by an integration test). The owner's stored permissions
// are informative: it always holds every permission.
export const BUILT_IN_ROLES = [
  {
    key: 'owner',
    name: 'Owner',
    scope: 'organization',
    permissions: [...ORGANIZATION_PERMISSIONS, ...PROJECT_PERMISSIONS],
  },
  {
    key: 'admin',
    name: 'Admin',
    scope: 'organization',
    permissions: [
      'organization.update',
      'members.invite',
      'members.manage',
      'projects.create',
      'projects.view_all',
      ...PROJECT_PERMISSIONS,
    ],
  },
  {
    key: 'member',
    name: 'Member',
    scope: 'organization',
    permissions: ['projects.create', 'project.view', 'project.edit'],
  },
  {
    key: 'editor',
    name: 'Editor',
    scope: 'project',
    permissions: ['project.view', 'project.edit', 'project.share'],
  },
  { key: 'viewer', name: 'Viewer', scope: 'project', permissions: ['project.view'] },
] as const;

export const INVITATION_ID_PREFIX = 'inv';
export const ACCESS_REQUEST_ID_PREFIX = 'acr';

// Stored statuses; a pending invitation past its expiry is reported as `expired`.
export const INVITATION_STATUSES = ['pending', 'accepted', 'declined', 'revoked'] as const;
export const INVITATION_TTL_DAYS = 7;
export const DAY_IN_MS = 86_400_000;
export const ACCESS_REQUEST_STATUSES = ['pending', 'accepted', 'refused', 'cancelled'] as const;
export const ACCESS_REQUEST_MESSAGE_MAX_LENGTH = 1000;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMAIL_MAX_LENGTH = 254;

// Links of the customer's front, configured on the instance.
export const TOKEN_PLACEHOLDER = '{token}';
export const ORGANIZATION_ID_PLACEHOLDER = '{organizationId}';
export const REQUEST_ID_PLACEHOLDER = '{requestId}';
export const URL_TEMPLATE_MAX_LENGTH = 500;
export const URL_TEMPLATE_PROTOCOLS = ['https:', 'http:'];

// Activity of an organization (ADR-021): what each category records. A type is the outbound
// event's name when one exists (ADR-018 § 2).
export const ACTIVITY_ID_PREFIX = 'act';
export const ACTIVITY_TYPES_BY_CATEGORY = {
  members: ['member.joined', 'member.role_changed', 'member.removed', 'invitation.sent'],
  credits: ['credits.granted'],
  projects: ['project.created', 'project.deleted'],
  sales: [
    'subscription.started',
    'subscription.renewed',
    'subscription.changed',
    'subscription.past_due',
    'subscription.canceled',
    'subscription.ended',
    'purchase.completed',
    'purchase.refunded',
  ],
} as const;
export const ACTIVITY_CATEGORIES = ['members', 'sales', 'credits', 'projects'] as const;
// How a member joined.
export const MEMBER_JOIN_ROUTES = ['creation', 'invitation', 'access_request'] as const;
export const ACTIVITY_TYPES = Object.values(ACTIVITY_TYPES_BY_CATEGORY).flat();
// What the organizations domain also tells the endpoints an admin registers (ADR-018 § 2): an
// application's backend revokes what it gave a member, or an organization, as soon as they go.
export const OUTBOUND_EVENT_TYPES = [
  'member.joined',
  'member.role_changed',
  'member.removed',
  'organization.deleted',
] as const;

// Organization logos (ADR-026).
export const ORGANIZATION_LOGO_ID_PREFIX = 'olg';
// 40 Crockford base32 characters: 200 random bits, never guessed.
export const ORGANIZATION_LOGO_ID_LENGTH = 40;
export const ORGANIZATION_LOGO_ID_PATTERN = /^olg_[0-9a-hjkmnp-tv-z]{40}$/;
export const LOGO_MAX_BYTES = 262_144;
export const LOGO_URL_MAX_LENGTH = 2048;
export const LOGO_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
// Where Pilo serves an uploaded logo: a path of the API, on whichever host serves it.
export const ORGANIZATION_LOGO_PATH = '/v1/organization-logos/';

// What a logo keeps of its container: everything but the metadata a photo carries (ADR-026 § 2).
export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
export const PNG_DROPPED_CHUNKS = ['eXIf', 'tEXt', 'zTXt', 'iTXt'] as const;
export const JPEG_DROPPED_MARKERS = [0xe1, 0xfe] as const;
export const WEBP_DROPPED_CHUNKS = ['EXIF', 'XMP '] as const;
// VP8X flags announcing the dropped chunks, cleared with them.
export const WEBP_METADATA_FLAGS = 0x0c;
