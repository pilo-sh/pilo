// The admin API of the public forms (libs/domains/early-access, libs/domains/contact).
export const GROWTH_API = {
  earlyAccessProfiles: '/v1/admin/early-access/profiles',
  earlyAccessSettings: '/v1/admin/early-access/settings',
  contactTopics: '/v1/admin/contact/topics',
  contactSettings: '/v1/admin/contact/settings',
  contactMessages: '/v1/admin/contact/messages',
  earlyAccessRequests: '/v1/admin/early-access/requests',
} as const;

export const GROWTH_QUERY_KEYS = {
  earlyAccessProfiles: ['growth', 'early-access', 'profiles'],
  earlyAccessSettings: ['growth', 'early-access', 'settings'],
  contactTopics: ['growth', 'contact', 'topics'],
  contactSettings: ['growth', 'contact', 'settings'],
  contactMessages: ['growth', 'contact', 'messages'],
  earlyAccessRequests: ['growth', 'early-access', 'requests'],
} as const;

// Contact messages and early-access requests read a page at a time.
export const CONTACT_MESSAGES_PAGE_SIZE = 50;
export const EARLY_ACCESS_PAGE_SIZE = 50;

export const EARLY_ACCESS_STATUSES = ['pending', 'invited', 'declined'] as const;
export const EARLY_ACCESS_TONES = {
  pending: 'warning',
  invited: 'success',
  declined: 'neutral',
} as const;

// A whitelist code: a capital first, then capitals, digits and _; up to 50.
export const GROWTH_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;
export const GROWTH_CODE_MAX_LENGTH = 50;
// Placeholder rows while a whitelist loads.
export const CODE_LIST_SKELETON_ROWS = 3;

// The referral link template: an absolute http(s) address holding {code} once, up to 500.
export const REFERRAL_CODE_PLACEHOLDER = '{code}';
export const REFERRAL_URL_TEMPLATE_MAX_LENGTH = 500;
export const REFERRAL_URL_PROTOCOLS: readonly string[] = ['https:', 'http:'];
export const REFERRAL_EXAMPLE = 'https://example.com/join?ref={code}';

// The sign-up page an invitation links to: an absolute http(s) address, up to 500.
export const SIGN_UP_URL_MAX_LENGTH = 500;
export const SIGN_UP_EXAMPLE = 'https://app.example.com/sign-up';

// The addresses told of each new contact message: up to 10.
export const MAX_NOTIFICATION_RECIPIENTS = 10;
export const NOTIFICATION_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const NOTIFICATION_EMAIL_MAX_LENGTH = 254;
// Keys that end a typed address and add it.
export const EMAIL_SEPARATOR_KEYS: readonly string[] = ['Enter', ',', ' ', ';'];
