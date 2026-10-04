import type {
  earlyAccessProfiles,
  earlyAccessRequests,
  earlyAccessSettings,
} from './early-access.schema.js';

export type EarlyAccessRequestRow = typeof earlyAccessRequests.$inferSelect;
export type EarlyAccessProfileRow = typeof earlyAccessProfiles.$inferSelect;
export type EarlyAccessSettingsRow = typeof earlyAccessSettings.$inferSelect;
