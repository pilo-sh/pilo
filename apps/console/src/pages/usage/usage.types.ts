// The usage section's shapes, as apps/api/openapi.json describes /v1/admin/usage/* (and the API
// keys a source reports with, /v1/admin/api-keys).

// A list as the admin API answers it.
export interface ItemList<T> {
  items: T[];
}

// A meter: what the product counts, in one unit. Never deleted; key and unit never change.
export interface UsageMeter {
  key: string;
  unit: string;
  description: string | null;
  active: boolean;
  // Over the last 30 UTC days, today included, across organizations (#297).
  activity: MeterActivity;
  createdAt: string;
  updatedAt: string;
}

// Events and quantity over the last 30 days; the UTC day of the last event ever, null if none.
export interface MeterActivity {
  events: number;
  quantity: number;
  lastEventDay: string | null;
}

// What POST /v1/admin/usage/meters takes.
export interface MeterInput {
  key: string;
  unit: string;
  description: string | null;
}

// What PATCH /v1/admin/usage/meters/{key} changes.
export interface MeterEditInput {
  description?: string | null;
  active?: boolean;
}

// A backend allowed to report usage, with the ids of the API keys it reports with.
export interface UsageSource {
  key: string;
  displayName: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  credentials: string[];
}

// What POST /v1/admin/usage/sources takes.
export interface SourceInput {
  key: string;
  displayName: string;
}

// What PATCH /v1/admin/usage/sources/{key} changes.
export interface SourceEditInput {
  displayName?: string;
  active?: boolean;
}

// An instance API key as GET /v1/admin/api-keys lists it.
export interface InstanceApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export type ApiKeyState = 'active' | 'revoked' | 'expired';

// A key a source reports with; `key` is absent once the key is no longer listed.
export interface SourceKey {
  id: string;
  key?: InstanceApiKey;
  state: ApiKeyState | 'unknown';
}

// A rule of a pricing version: what one unit of a meter costs in credits when the event's
// dimensions match all of the rule's.
export interface PricingRule {
  meter: string;
  dimensions: Record<string, string>;
  rate: number;
  priority: number;
}

// A pricing version; the last one is in force and none ever changes.
export interface PricingVersion {
  number: number;
  rules: PricingRule[];
  publishedAt: string;
}

// A condition of a rule as the editor holds it.
export interface RuleCondition {
  key: string;
  value: string;
}

// A rule as the editor holds it, typed.
export interface PricingRuleForm {
  uid: string;
  meter: string;
  dimensions: RuleCondition[];
  rate: string;
  priority: string;
}

export type RuleField = 'meter' | 'rate' | 'priority';

// A difference between the version in force and the rules about to be published.
export interface PricingChange {
  kind: 'added' | 'removed' | 'changed';
  meter: string;
  dimensions: Record<string, string>;
  from?: PricingRule;
  to?: PricingRule;
}

// What a reservation asking for more credits than available meets.
export type ReservationPolicy = 'DENY_OVER_AVAILABLE' | 'ALLOW_DEBT';

// The usage settings as GET /v1/admin/usage/settings answers them.
export interface UsageSettings {
  unitName: string;
  reservationPolicy: ReservationPolicy;
  debtLimit: number;
  reservationDefaultTtlSeconds: number;
  reservationMaxTtlSeconds: number;
  updatedAt: string | null;
}

// What PUT /v1/admin/usage/settings changes; fields left out keep their value.
export type UsageSettingsInput = Partial<Omit<UsageSettings, 'updatedAt'>>;

export type DurationUnit = 'minutes' | 'hours' | 'days';

// A duration as typed: an amount in a unit.
export interface DurationForm {
  amount: string;
  unit: DurationUnit;
}

export type ReservationField = 'defaultTtl' | 'maxTtl' | 'defaultOverMax';
