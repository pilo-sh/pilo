import type { EMAIL_TYPES, OPERATOR_NOTIFICATION_EVENTS } from './notifications.constants.js';

export type EmailType = (typeof EMAIL_TYPES)[number];

export type EmailVariables = Record<string, string>;

export interface EmailTemplateContent {
  subject: string;
  text: string;
  html: string;
}

// An email the application wrote itself.
export interface ApplicationEmail extends EmailTemplateContent {
  to: string;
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

// A sales event an admin may be told about by email (#544).
export type OperatorNotificationEvent = (typeof OPERATOR_NOTIFICATION_EVENTS)[number];

export type OperatorNotificationChoices = Record<OperatorNotificationEvent, boolean>;

// What one admin of the application asked to be told about by email.
export interface OperatorNotificationPreferencesState {
  adminId: string;
  events: OperatorNotificationChoices;
  updatedAt: Date;
}
