import type { RouteName } from '@/app/routes.types';

// The instance's SMTP settings, as GET /v1/admin/email/settings answers: the password is never
// read back, only whether one is stored.
export interface EmailSettings {
  configured: boolean;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean | null;
  smtpUsername: string | null;
  smtpPasswordSet: boolean;
  fromAddress: string | null;
  fromName: string | null;
  defaultLocale: string | null;
  updatedAt: string | null;
}

// PUT /v1/admin/email/settings: the password omitted keeps the stored one, null removes it.
export interface EmailSettingsInput {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string | null;
  smtpPassword?: string | null;
  fromAddress: string;
  fromName: string | null;
  defaultLocale: string;
}

export type SmtpEncryption = 'starttls' | 'tls';

// The settings form, as typed.
export interface EmailSettingsForm {
  host: string;
  port: string;
  encryption: SmtpEncryption;
  username: string;
  password: string;
  fromAddress: string;
  fromName: string;
  defaultLocale: string;
}

// What a test email answered: sent, or what to check.
export type TestEmailResult = { ok: true; to: string } | { ok: false; title: string; text: string };

// One email in one language (GET /v1/admin/email/templates): built-in or the instance's own.
export interface EmailTemplate {
  type: string;
  locale: string;
  subject: string;
  text: string;
  html: string;
  customized: boolean;
  updatedAt: string | null;
  variables: string[];
}

export interface EmailTemplateContent {
  subject: string;
  html: string;
  text: string;
}

export type EmailTemplatePart = keyof EmailTemplateContent;

export type EmailTemplateView = 'html' | 'text' | 'preview';

// The emails of one area, in the design's order.
export interface EmailTemplateGroup {
  id: string;
  types: readonly string[];
}

// A row of the templates list: one email, and its state in each language.
export interface EmailTemplateRow {
  type: string;
  locale: string;
  locales: Readonly<Record<string, boolean | undefined>>;
}

// A tab of the emails page.
export interface EmailTab {
  route: RouteName;
  labelKey: string;
}
