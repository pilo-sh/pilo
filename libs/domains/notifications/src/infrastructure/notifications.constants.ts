export const NOTIFICATIONS_CONSTRAINTS = {
  singleSettingsRowCheck: 'email_settings_single_row_check',
  templatesPrimaryKey: 'email_templates_pkey',
  operatorPreferencesPrimaryKey: 'operator_notification_preferences_pkey',
} as const;

// The instance's email settings live in one row with this id.
export const EMAIL_SETTINGS_ROW_ID = 1;

// SMTP timeouts: a slow server fails the attempt (and the job is retried) instead of hanging.
export const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
export const SMTP_GREETING_TIMEOUT_MS = 10_000;
export const SMTP_SOCKET_TIMEOUT_MS = 30_000;
export const UNKNOWN_DELIVERY_FAILURE = 'EUNKNOWN';
