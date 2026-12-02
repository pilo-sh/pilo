import type { EMAIL_TYPES } from './notifications.constants.js';

export type EmailType = (typeof EMAIL_TYPES)[number];

export type EmailVariables = Record<string, string>;

export interface EmailTemplateContent {
  subject: string;
  text: string;
  html: string;
}

export interface EmailTemplateState extends EmailTemplateContent {
  type: EmailType;
  locale: string;
  updatedAt: Date;
}

export interface EmailSettingsState {
  smtpHost: string;
  smtpPort: number;
  // true: TLS from the first byte (port 465); false: STARTTLS when the server products it.
  smtpSecure: boolean;
  smtpUsername: string | null;
  // Encrypted by the application layer: the domain never sees the clear password.
  encryptedSmtpPassword: string | null;
  fromAddress: string;
  fromName: string | null;
  defaultLocale: string;
  updatedAt: Date;
}

export interface ConfigureEmailSettings {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string | null;
  encryptedSmtpPassword: string | null;
  fromAddress: string;
  fromName: string | null;
  defaultLocale: string;
  now: Date;
}
