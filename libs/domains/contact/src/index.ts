// Public API of the contact domain: the module, and the team notifier port apps/api provides.
export { CONTACT_TEAM_NOTIFIER } from './application/contact.constants.js';
export type {
  ContactTeamNotifier,
  NewContactMessageNotification,
} from './application/contact.types.js';
export { ContactModule } from './contact.module.js';
export type { ContactMessageState } from './domain/contact.types.js';
