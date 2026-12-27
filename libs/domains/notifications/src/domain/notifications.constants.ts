// Emails Pilo features send. Each type declares the variables its templates may use.
export const EMAIL_TYPES = [
  'contact_message_received',
  'email_verification_code',
  'password_reset',
  'password_changed',
  'sign_in_method_linked',
  'sign_in_method_unlinked',
  'email_change_code',
  'email_changed',
  'two_factor_enabled',
  'two_factor_disabled',
  'organization_invitation',
  'access_request_received',
  'access_request_accepted',
  'access_request_refused',
  'project_invitation',
  'project_access_request_received',
  'project_access_request_accepted',
  'project_access_request_refused',
  'early_access_invitation',
  'operator_subscription_started',
  'operator_subscription_renewed',
  'operator_subscription_canceled',
  'operator_subscription_past_due',
  'operator_purchase_completed',
  'operator_purchase_refunded',
] as const;

// What every operator notification may say about the sale (#544).
export const OPERATOR_EMAIL_VARIABLES = [
  'organizationName',
  'productName',
  'amount',
  'eventType',
  'occurredAt',
] as const;

// The sales events an admin may be told about by email (#544): webhook event types, each with
// its email. None is sent until the admin turns it on.
export const OPERATOR_NOTIFICATION_EVENTS = [
  'subscription.started',
  'subscription.renewed',
  'subscription.canceled',
  'subscription.past_due',
  'purchase.completed',
  'purchase.refunded',
] as const;

export const OPERATOR_NOTIFICATION_EMAIL_TYPES = {
  'subscription.started': 'operator_subscription_started',
  'subscription.renewed': 'operator_subscription_renewed',
  'subscription.canceled': 'operator_subscription_canceled',
  'subscription.past_due': 'operator_subscription_past_due',
  'purchase.completed': 'operator_purchase_completed',
  'purchase.refunded': 'operator_purchase_refunded',
} as const;

export const EMAIL_TYPE_VARIABLES = {
  contact_message_received: ['name', 'email', 'topic', 'message'],
  email_verification_code: ['code', 'firstName', 'expiresInMinutes'],
  password_reset: ['firstName', 'resetUrl', 'expiresInMinutes'],
  password_changed: ['firstName'],
  sign_in_method_linked: ['firstName', 'providerName'],
  // A provider was removed from the account's sign-in methods (#424).
  sign_in_method_unlinked: ['firstName', 'providerName'],
  // Sent to the new address, which the code proves (#404).
  email_change_code: ['code', 'firstName', 'newEmail', 'expiresInMinutes'],
  // Sent to the address the account had before the change (#404).
  email_changed: ['firstName', 'newEmail'],
  // Two-factor authentication was turned on, or off, for the account (#432).
  two_factor_enabled: ['firstName'],
  two_factor_disabled: ['firstName'],
  organization_invitation: [
    'inviterName',
    'organizationName',
    'roleName',
    'invitationUrl',
    'expiresInDays',
  ],
  access_request_received: [
    'requesterName',
    'requesterEmail',
    'organizationName',
    'message',
    'reviewUrl',
  ],
  access_request_accepted: ['organizationName'],
  access_request_refused: ['organizationName'],
  project_invitation: [
    'inviterName',
    'projectName',
    'organizationName',
    'roleName',
    'invitationUrl',
    'expiresInDays',
  ],
  project_access_request_received: [
    'requesterName',
    'requesterEmail',
    'projectName',
    'message',
    'reviewUrl',
  ],
  project_access_request_accepted: ['projectName'],
  project_access_request_refused: ['projectName'],
  early_access_invitation: ['signUpUrl'],
  // Sales of the application, to the admins who asked for them (#544).
  operator_subscription_started: OPERATOR_EMAIL_VARIABLES,
  operator_subscription_renewed: OPERATOR_EMAIL_VARIABLES,
  operator_subscription_canceled: [
    ...OPERATOR_EMAIL_VARIABLES,
    'cancellationReason',
    'cancellationComment',
  ],
  operator_subscription_past_due: OPERATOR_EMAIL_VARIABLES,
  operator_purchase_completed: OPERATOR_EMAIL_VARIABLES,
  operator_purchase_refunded: OPERATOR_EMAIL_VARIABLES,
} as const satisfies Record<(typeof EMAIL_TYPES)[number], readonly string[]>;

// Built-in templates exist in these locales; the instance may override any type and locale.
export const BUILT_IN_TEMPLATE_LOCALES = ['en', 'fr'] as const;
export const FALLBACK_TEMPLATE_LOCALE = 'en';

export const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const LINE_BREAK_PATTERN = /[\r\n]/;
export const HOSTNAME_PATTERN = /^[A-Za-z0-9.-]{1,253}$/;
export const TEMPLATE_VARIABLE_PATTERN = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;

export const SMTP_PORT_MIN = 1;
export const SMTP_PORT_MAX = 65535;
// The ports mail is submitted on. Where applications share the instance (an operated instance),
// an SMTP server answers on one of these: any other port would turn the email settings into a way
// to open connections to whatever listens on a public host.
export const MAIL_SUBMISSION_PORTS: readonly number[] = [25, 465, 587, 2525];
export const SMTP_USERNAME_MAX_LENGTH = 255;
export const SMTP_PASSWORD_MAX_LENGTH = 1024;
export const FROM_NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 254;
export const SUBJECT_MAX_LENGTH = 200;
export const TEXT_BODY_MAX_LENGTH = 20_000;
export const HTML_BODY_MAX_LENGTH = 100_000;

export const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
