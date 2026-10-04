export const CONTACT_CONSTRAINTS = {
  createdAtIndex: 'contact_messages_created_at_idx',
  singleSettingsRowCheck: 'contact_settings_single_row_check',
} as const;

// The instance's contact settings live in one row with this id.
export const CONTACT_SETTINGS_ROW_ID = 1;
