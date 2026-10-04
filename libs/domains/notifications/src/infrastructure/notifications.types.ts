import type { emailSettings, emailTemplates } from './notifications.schema.js';

export type EmailSettingsRow = typeof emailSettings.$inferSelect;
export type EmailTemplateRow = typeof emailTemplates.$inferSelect;
