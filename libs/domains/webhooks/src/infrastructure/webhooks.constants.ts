export const WEBHOOKS_CONSTRAINTS = {
  disabledReasonCheck: 'webhook_endpoints_disabled_reason_check',
  singleSettingsRowCheck: 'webhook_settings_single_row_check',
} as const;

// The instance's webhook settings live in one row with this id.
export const WEBHOOK_SETTINGS_ROW_ID = 1;
