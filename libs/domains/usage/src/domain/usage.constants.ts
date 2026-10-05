export const USAGE_EVENT_ID_PREFIX = 'uev';
export const CREDIT_GRANT_ID_PREFIX = 'grt';
export const LEDGER_ENTRY_ID_PREFIX = 'led';

// Amounts are integers of micro-credits: 1 credit = 1 000 000 micro-credits, no floating point.
export const MICRO = 1_000_000;
export const MICRO_DIGITS = 6;
// Platform's technical limit, not a business rule: every amount and every result of arithmetic
// on amounts (costs, balances, debt, totals) is a safe integer of millionths, so at most about
// 9 billion credits, or units of a meter per event line.
export const MAX_SAFE_UNITS = Math.floor(Number.MAX_SAFE_INTEGER / MICRO);
// A manual gesture stays within a sane amount.
export const MAX_CREDITS = 1_000_000_000;

export const METER_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/;
export const SOURCE_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/;
export const UNIT_MAX_LENGTH = 30;
export const DESCRIPTION_MAX_LENGTH = 300;
export const NAME_MAX_LENGTH = 100;
export const UNIT_NAME_MAX_LENGTH = 50;

export const DIMENSION_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,31}$/;
export const DIMENSION_VALUE_MAX_LENGTH = 64;
export const MAX_DIMENSIONS = 10;

export const EXTERNAL_ID_MAX_LENGTH = 200;
export const MAX_EVENT_ITEMS = 50;
export const QUANTITY_MAX = MAX_SAFE_UNITS;
export const METADATA_MAX_BYTES = 4096;

export const MAX_RULES_PER_VERSION = 500;
// Rates in credits per unit, with at most 6 decimals (one micro-credit).
export const RATE_MAX = 1_000_000;

export const LEDGER_KINDS = ['grant', 'consumption', 'expiry', 'adjustment'] as const;
export const GRANT_ORIGINS = ['catalog', 'manual'] as const;
export const DEFAULT_UNIT_NAME = 'credits';
export const GRANT_REASON_MAX_LENGTH = 200;
