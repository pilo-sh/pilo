export const WEBHOOKS_CONSTRAINTS = {
  disabledReasonCheck: 'webhook_endpoints_disabled_reason_check',
  singleSettingsRowCheck: 'webhook_settings_single_row_check',
  eventTypeCheck: 'webhook_events_type_check',
  deliveryStatusCheck: 'webhook_deliveries_status_check',
  deliveryOnceIndex: 'webhook_deliveries_event_endpoint_unique',
  deliveryDueIndex: 'webhook_deliveries_due_idx',
  deliveryEndpointIndex: 'webhook_deliveries_endpoint_idx',
  undispatchedIndex: 'webhook_events_undispatched_idx',
  occurredIndex: 'webhook_events_occurred_at_idx',
  attemptErrorCheck: 'webhook_delivery_attempts_error_check',
  attemptDeliveryIndex: 'webhook_delivery_attempts_delivery_idx',
} as const;

// The instance's webhook settings live in one row with this id.
export const WEBHOOK_SETTINGS_ROW_ID = 1;

export const WEBHOOK_USER_AGENT = 'Platform-Webhooks/1.0';
// Marks the lookup error of a refused address, to tell it from a network error.
export const ADDRESS_REFUSED_CODE = 'WEBHOOK_ADDRESS_REFUSED';
export const TIMEOUT_CODE = 'WEBHOOK_TIMEOUT';
export const UNRESOLVED_CODES: readonly string[] = [
  'ENOTFOUND',
  'EAI_AGAIN',
  'EAI_NONAME',
  'ENODATA',
];
export const TLS_CODE_PATTERN = /^(ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_)/;
