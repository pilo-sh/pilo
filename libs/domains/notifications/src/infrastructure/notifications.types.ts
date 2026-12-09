import type { emailSettings, emailTemplates } from './notifications.schema.js';

export type EmailSettingsRow = typeof emailSettings.$inferSelect;
export type EmailTemplateRow = typeof emailTemplates.$inferSelect;

// What the SMTP transport connects to: the server as it was set, or the address that was checked
// with the server's name kept for TLS.
export interface SmtpTarget {
  host: string;
  servername?: string;
}
