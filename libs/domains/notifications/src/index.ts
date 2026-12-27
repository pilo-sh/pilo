// Public API of the notifications domain: the API and worker modules, QueueEmail for other
// domains (through ports wired in apps/api), and the email types they may send.
export { GetEmailSettings } from './application/get-email-settings.js';
export { QueueEmail } from './application/queue-email.js';
export type {
  OperatorEvent,
  OperatorEventDescription,
  OperatorEventDetails,
  OperatorEventFeed,
  OperatorNotificationCursor,
  OperatorRecipient,
  OperatorRecipients,
  OutgoingEmail,
} from './application/notifications.types.js';
export {
  OPERATOR_EVENT_DETAILS,
  OPERATOR_EVENT_FEED,
  OPERATOR_RECIPIENTS,
} from './application/notifications.constants.js';
export type { EmailType } from './domain/notifications.types.js';
export { NotificationsModule } from './notifications.module.js';
export { NotificationsWorkerModule } from './notifications-worker.module.js';
