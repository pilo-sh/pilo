import type { PageRequest, Positioned } from '@pilo/pagination';
import type { CreditGrant } from '../domain/credit-grant.js';
import type { CreditReservation } from '../domain/credit-reservation.js';
import type { Meter } from '../domain/meter.js';
import type { PricingVersion } from '../domain/pricing-version.js';
import type { UsageEvent } from '../domain/usage-event.js';
import type { UsageSettings } from '../domain/usage-settings.js';
import type { UsageSource } from '../domain/usage-source.js';
import type {
  CreditAllocation,
  Dimensions,
  LedgerEntryState,
  UsageEventState,
  Person,
  SourceCredentialState,
  UsageItemInput,
} from '../domain/usage.types.js';
import type { USAGE_GROUPINGS } from './usage.constants.js';

// Ports implemented by the infrastructure layer.

export interface MeterRepository {
  list(): Promise<Meter[]>;
  // Per meter with at least one recorded line: the lines and quantity since `sinceDay`, and the
  // last day it was used at all (daily aggregates, every organization).
  activity(sinceDay: string): Promise<MeterActivity[]>;
  findByKey(key: string): Promise<Meter | null>;
  insert(meter: Meter): Promise<'saved' | 'key_taken'>;
  save(meter: Meter): Promise<void>;
}

export interface UsageSourceRepository {
  list(): Promise<UsageSource[]>;
  findByKey(key: string): Promise<UsageSource | null>;
  insert(source: UsageSource): Promise<'saved' | 'key_taken'>;
  save(source: UsageSource): Promise<void>;
  // Of one source, or of every source.
  credentials(sourceKey?: string): Promise<SourceCredentialState[]>;
  findByCredential(apiKeyId: string): Promise<UsageSource | null>;
  // Idempotent for the same source; 'taken' when the key reports for another source (the
  // database enforces one source per key).
  link(credential: SourceCredentialState): Promise<'linked' | 'taken'>;
  // false when the key was not linked to this source.
  unlink(sourceKey: string, apiKeyId: string): Promise<boolean>;
}

export interface PricingVersionRepository {
  list(): Promise<PricingVersion[]>;
  // The latest published version, in force for new events.
  current(): Promise<PricingVersion | null>;
  // false when another version with this number was published concurrently.
  insert(version: PricingVersion): Promise<boolean>;
}

export interface UsageSettingsRepository {
  get(): Promise<UsageSettings>;
  save(settings: UsageSettings): Promise<void>;
}

export type UsageGrouping = (typeof USAGE_GROUPINGS)[number];

export interface UsageReportRow {
  key: string;
  quantityMicro: number;
  costMicro: number;
  // Number of event lines (an event has one line per meter).
  lines: number;
}

export interface UsageSince {
  costMicro: number;
  quantityMicroByMeter: Map<string, number>;
}

// One organization's credits, read and changed under a lock on the organization.
export interface OrganizationCredits {
  grants(): Promise<CreditGrant[]>;
  debtMicro(): Promise<number>;
  importedAllocationIds(): Promise<Set<string>>;
  insertGrant(grant: CreditGrant): Promise<void>;
  saveGrant(grant: CreditGrant): Promise<void>;
  setDebt(debtMicro: number): Promise<void>;
  appendLedger(entries: LedgerEntryState[]): Promise<void>;
  findEvent(source: string, externalId: string): Promise<UsageEvent | null>;
  // false when the (source, id) pair already exists.
  insertEvent(event: UsageEvent): Promise<boolean>;
  addToAggregates(event: UsageEvent): Promise<void>;
  // Reservations still PENDING (possibly past their expiry, which is lazy).
  pendingReservations(): Promise<CreditReservation[]>;
  findReservation(id: string): Promise<CreditReservation | null>;
  findReservationByKey(
    sourceKey: string,
    idempotencyKey: string,
  ): Promise<CreditReservation | null>;
  // false when the (source, idempotency key) pair already exists.
  insertReservation(reservation: CreditReservation): Promise<boolean>;
  saveReservation(reservation: CreditReservation): Promise<void>;
  // Consumption of events that occurred since `since`.
  usageSince(since: Date): Promise<UsageSince>;
  ledger(limit: number, before: Date | null): Promise<LedgerEntryState[]>;
  // The events recorded before `before` (all when null), most recent first (#534).
  recentEvents(limit: number, before: Date | null): Promise<UsageEventState[]>;
  // One page of the consumption between two instants, grouped and ordered by day, meter or
  // project, read in the query: up to `limit + 1` groups after the request's place.
  reportPage(
    from: Date,
    to: Date,
    groupBy: UsageGrouping,
    request: PageRequest,
  ): Promise<Positioned<UsageReportRow>[]>;
}

export interface CreditsStore {
  forOrganization<T>(
    organizationId: string,
    work: (credits: OrganizationCredits) => Promise<T>,
  ): Promise<T>;
}

export interface PayloadHasher {
  hash(value: unknown): string;
}

export interface PersonResolver {
  resolve(sessionToken: string): Promise<Person | null>;
}

export interface OrganizationMembership {
  permissions: string[] | null;
}

export interface OrganizationDirectory {
  membership(organizationId: string, accountId: string): Promise<OrganizationMembership | null>;
}

export interface MeterInclusion {
  meter: string;
  amount: number;
  periodStart: Date;
  periodEnd: Date;
}

// The catalog: allocations granted to an organization, after its lazy renewal.
export interface AllocationSource {
  allocations(
    organizationId: string,
  ): Promise<{ credits: CreditAllocation[]; meters: MeterInclusion[] }>;
}

// The api-keys domain.
export interface CredentialDirectory {
  // false for unknown or revoked keys.
  isActive(apiKeyId: string): Promise<boolean>;
}

export interface SourceView {
  source: UsageSource;
  // Ids of the API keys reporting for the source.
  credentials: string[];
}

export type Clock = () => Date;

// Use case inputs and results.

export interface RecordUsageInput {
  // The authenticated API key: it determines the source.
  apiKeyId: string;
  // Deprecated: when sent, it must be the key's source.
  source?: string;
  // A reservation of the same organization and source.
  reservationId?: string | null;
  id: string;
  organizationId: string;
  projectId?: string | null;
  occurredAt: Date;
  items: UsageItemInput[];
  metadata?: Record<string, unknown>;
}

export interface ReserveCreditsInput {
  apiKeyId: string;
  organizationId: string;
  // In credits, 6 decimals at most.
  amount: number;
  idempotencyKey: string;
  reference?: string | null;
  expiresAt?: Date | null;
}

export interface ReservationResult {
  reservation: CreditReservation;
  // false on a retry with the same idempotency key and content.
  created: boolean;
}

// An organization's credits read by a usage source's API key, without a session.
export interface SourceCreditsInput {
  apiKeyId: string;
  organizationId: string;
}

export interface ReservationInput {
  apiKeyId: string;
  organizationId: string;
  reservationId: string;
}

export interface RecordUsageResult {
  event: UsageEvent;
  created: boolean;
  availableMicro: number;
}

export interface CreditsView {
  unitName: string;
  availableMicro: number;
  // The next grants to expire with credits left.
  nextExpiry: { at: Date; amountMicro: number } | null;
  // Held by pending reservations.
  reservedMicro: number;
  debtMicro: number;
  // The current recurring credit allocations, when any.
  period: { start: Date; end: Date } | null;
  allowanceMicro: number;
  usedMicro: number;
  included: {
    meter: string;
    amount: number;
    usedMicro: number;
    periodStart: Date;
    periodEnd: Date;
  }[];
}

export interface PricingRuleInput {
  meter: string;
  dimensions: Dimensions;
  rate: number;
  priority: number;
}

export interface UsageReportInput {
  from: Date;
  to: Date;
  groupBy: UsageGrouping;
  // Which groups: one page of them, in the order of their key.
  page: PageRequest;
}

export interface MeterActivity {
  meter: string;
  // Event lines (one per event and meter) and quantity since the window's first day.
  lines: number;
  quantityMicro: number;
  // UTC day (YYYY-MM-DD) of the last event, null when never used.
  lastDay: string | null;
}

export interface MeterView {
  meter: Meter;
  activity: MeterActivity;
}
