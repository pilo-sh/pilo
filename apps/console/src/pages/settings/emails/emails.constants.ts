import type {
  EmailTab,
  EmailTemplateGroup,
  EmailTemplateView,
  SmtpEncryption,
} from './emails.types';

// libs/domains/notifications, email-admin.controller.ts.
export const EMAIL_API = {
  settings: '/v1/admin/email/settings',
  test: '/v1/admin/email/test',
  templates: '/v1/admin/email/templates',
} as const;

export const EMAIL_SETTINGS_KEY = ['email-settings'] as const;
export const EMAIL_TEMPLATES_KEY = ['email-templates'] as const;

export const EMAIL_TABS: readonly EmailTab[] = [
  { route: 'emailSettings', labelKey: 'emails.tabs.sending' },
  { route: 'emailTemplates', labelKey: 'emails.tabs.templates' },
];

// The two ways to encrypt the SMTP connection, and the port each one usually goes with: choosing
// one moves a usual port to the other's.
export const SMTP_ENCRYPTIONS: readonly SmtpEncryption[] = ['starttls', 'tls'];
export const SMTP_ENCRYPTION_PORTS: Readonly<Record<SmtpEncryption, number>> = {
  starttls: 587,
  tls: 465,
};

// The languages emails are built in (libs/domains/notifications, BUILT_IN_TEMPLATE_LOCALES).
export const EMAIL_LOCALES: readonly string[] = ['en', 'fr'];

// The API's answer when the SMTP server refused a test email; details.reason holds its code.
export const EMAIL_DELIVERY_FAILED = 'EMAIL_DELIVERY_FAILED';

// What a refused test email asks to check, by the SMTP error code; any other code is shown as is.
export const SMTP_FAILURES: Readonly<Record<string, string>> = {
  EAUTH: 'auth',
  ENOAUTH: 'auth',
  ECONNECTION: 'connection',
  ETIMEDOUT: 'connection',
  ESOCKET: 'connection',
  EDNS: 'connection',
  ETLS: 'tls',
  EREQUIRETLS: 'tls',
  EENVELOPE: 'envelope',
  EMESSAGE: 'envelope',
};

// The emails Platform sends, by area and in the design's order (libs/domains/notifications,
// EMAIL_TYPES). An email the API does not list is not shown.
export const EMAIL_TEMPLATE_GROUPS: readonly EmailTemplateGroup[] = [
  {
    id: 'account',
    types: [
      'email_verification_code',
      'password_reset',
      'password_changed',
      'sign_in_method_linked',
      'sign_in_method_unlinked',
      'email_change_code',
      'email_changed',
      'two_factor_enabled',
      'two_factor_disabled',
    ],
  },
  {
    id: 'organizations',
    types: [
      'organization_invitation',
      'access_request_received',
      'access_request_accepted',
      'access_request_refused',
    ],
  },
  {
    id: 'projects',
    types: [
      'project_invitation',
      'project_access_request_received',
      'project_access_request_accepted',
      'project_access_request_refused',
    ],
  },
  { id: 'earlyAccess', types: ['early_access_invitation'] },
  { id: 'contact', types: ['contact_message_received'] },
  {
    id: 'sales',
    types: [
      'operator_subscription_started',
      'operator_subscription_renewed',
      'operator_subscription_canceled',
      'operator_subscription_past_due',
      'operator_purchase_completed',
      'operator_purchase_refunded',
    ],
  },
];

export const EMAIL_TEMPLATE_VIEWS: readonly EmailTemplateView[] = ['html', 'text', 'preview'];

// What the preview puts in each placeholder; a variable without a sample shows its name.
export const EMAIL_SAMPLE_VALUES: Readonly<Record<string, string>> = {
  firstName: 'Camille',
  name: 'Camille Martin',
  email: 'camille@example.com',
  requesterName: 'Camille Martin',
  requesterEmail: 'camille@example.com',
  inviterName: 'Alex Dupont',
  organizationName: 'Acme',
  projectName: 'Website',
  roleName: 'Member',
  topic: 'Pricing',
  message: 'Hello, I would like to know more.',
  code: '482916',
  expiresInMinutes: '60',
  expiresInDays: '7',
  resetUrl: 'https://example.com/reset',
  invitationUrl: 'https://example.com/invitation',
  reviewUrl: 'https://example.com/review',
  signUpUrl: 'https://example.com/sign-up',
  productName: 'Pro',
  amount: '€29.00',
  eventType: 'subscription.started',
  occurredAt: '2026-12-27 10:30 UTC',
  cancellationReason: 'Too expensive',
  cancellationComment: 'We will come back next quarter.',
};

// A `{{variable}}` placeholder, as the API reads them (TEMPLATE_VARIABLE_PATTERN).
export const TEMPLATE_VARIABLE_PATTERN = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;

// Escaped in a preview's values, as the API escapes them in the HTML it sends.
export const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// The preview draws the email as a mail client would: on its own white page, whatever the
// console's theme.
export const PREVIEW_DOCUMENT_START =
  '<!doctype html><html><head><meta charset="utf-8"><style>:root{color-scheme:light}body{margin:0;padding:24px;font:14px/1.6 system-ui,sans-serif;color:#1a1a1a;background:#fff}</style></head><body>';
export const PREVIEW_DOCUMENT_END = '</body></html>';

// The editor's form, submitted from the page header's Save.
export const EMAIL_TEMPLATE_FORM_ID = 'email-template-form';
