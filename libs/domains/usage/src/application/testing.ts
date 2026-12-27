import { inMemoryPage, type PageRequest } from '@pilo/pagination';
import { CreditGrant } from '../domain/credit-grant.js';
import { CreditReservation } from '../domain/credit-reservation.js';
import { Meter } from '../domain/meter.js';
import { PricingVersion } from '../domain/pricing-version.js';
import { UsageEvent } from '../domain/usage-event.js';
import { UsageSettings } from '../domain/usage-settings.js';
import { UsageSource } from '../domain/usage-source.js';
import type {
  CreditAllocation,
  CreditGrantState,
  CreditReservationState,
  LedgerEntryState,
  MeterState,
  Person,
  PricingVersionState,
  SourceCredentialState,
  UsageEventState,
  UsageSourceState,
} from '../domain/usage.types.js';
import type {
  AllocationSource,
  CredentialDirectory,
  CreditsStore,
  MeterInclusion,
  MeterActivity,
  MeterRepository,
  OrganizationCredits,
  OrganizationDirectory,
  OrganizationMembership,
  PayloadHasher,
  PersonResolver,
  PricingVersionRepository,
  UsageGrouping,
  UsageSettingsRepository,
  UsageSourceRepository,
} from './usage.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).

export class InMemoryMeters implements MeterRepository {
  readonly rows = new Map<string, MeterState>();
  readonly activities: MeterActivity[] = [];
  // The first day of each activity read.
  readonly activitySince: string[] = [];

  async activity(sinceDay: string) {
    this.activitySince.push(sinceDay);
    return this.activities;
  }

  async list() {
    return [...this.rows.values()].map((state) => Meter.restore(state));
  }

  async findByKey(key: string) {
    const state = this.rows.get(key);
    return state ? Meter.restore(state) : null;
  }

  async insert(meter: Meter) {
    if (this.rows.has(meter.key)) {
      return 'key_taken' as const;
    }
    this.rows.set(meter.key, meter.toState());
    return 'saved' as const;
  }

  async save(meter: Meter) {
    this.rows.set(meter.key, meter.toState());
  }
}

export class InMemorySources implements UsageSourceRepository {
  readonly rows = new Map<string, UsageSourceState>();

  async list() {
    return [...this.rows.values()].map((state) => UsageSource.restore(state));
  }

  async findByKey(key: string) {
    const state = this.rows.get(key);
    return state ? UsageSource.restore(state) : null;
  }

  async insert(source: UsageSource) {
    if (this.rows.has(source.key)) {
      return 'key_taken' as const;
    }
    this.rows.set(source.key, source.toState());
    return 'saved' as const;
  }

  async save(source: UsageSource) {
    this.rows.set(source.key, source.toState());
  }

  // By API key id: one source per key, like the database's primary key.
  readonly links = new Map<string, SourceCredentialState>();

  async credentials(sourceKey?: string) {
    return [...this.links.values()].filter(
      (credential) => sourceKey === undefined || credential.sourceKey === sourceKey,
    );
  }

  async findByCredential(apiKeyId: string) {
    const credential = this.links.get(apiKeyId);
    return credential ? this.findByKey(credential.sourceKey) : null;
  }

  async link(credential: SourceCredentialState) {
    const existing = this.links.get(credential.apiKeyId);
    if (existing) {
      return existing.sourceKey === credential.sourceKey ? ('linked' as const) : ('taken' as const);
    }
    this.links.set(credential.apiKeyId, credential);
    return 'linked' as const;
  }

  async unlink(sourceKey: string, apiKeyId: string) {
    if (this.links.get(apiKeyId)?.sourceKey !== sourceKey) {
      return false;
    }
    return this.links.delete(apiKeyId);
  }
}

export class InMemoryApiKeys implements CredentialDirectory {
  readonly active = new Set<string>();

  async isActive(apiKeyId: string) {
    return this.active.has(apiKeyId);
  }
}

export class InMemoryPricingVersions implements PricingVersionRepository {
  readonly rows: PricingVersionState[] = [];

  async list() {
    return this.rows.map((state) => PricingVersion.restore(state));
  }

  async current() {
    const state = this.rows.at(-1);
    return state ? PricingVersion.restore(state) : null;
  }

  async insert(version: PricingVersion) {
    if (this.rows.some((state) => state.number === version.number)) {
      return false;
    }
    this.rows.push(version.toState());
    return true;
  }
}

export class InMemoryUsageSettings implements UsageSettingsRepository {
  state = UsageSettings.initial().toState();

  async get() {
    return UsageSettings.restore(this.state);
  }

  async save(settings: UsageSettings) {
    this.state = settings.toState();
  }
}

export class InMemoryCredits implements CreditsStore {
  readonly grants = new Map<string, CreditGrantState>();
  readonly reservations = new Map<string, CreditReservationState>();
  readonly events: UsageEventState[] = [];
  readonly ledger: LedgerEntryState[] = [];
  readonly debts = new Map<string, number>();
  // What the last page was asked with: a list read page by page never reads more.
  lastPageRequest: PageRequest | undefined;

  forOrganization<T>(
    organizationId: string,
    work: (credits: OrganizationCredits) => Promise<T>,
  ): Promise<T> {
    const events = () => this.events.filter((event) => event.organizationId === organizationId);
    return work({
      grants: async () =>
        [...this.grants.values()]
          .filter((state) => state.organizationId === organizationId)
          .map((state) => CreditGrant.restore(state)),
      debtMicro: async () => this.debts.get(organizationId) ?? 0,
      importedAllocationIds: async () =>
        new Set(
          [...this.grants.values()]
            .filter(
              (state) => state.organizationId === organizationId && state.allocationId !== null,
            )
            .map((state) => state.allocationId!),
        ),
      insertGrant: async (grant) => {
        this.grants.set(grant.id, grant.toState());
      },
      saveGrant: async (grant) => {
        this.grants.set(grant.id, grant.toState());
      },
      setDebt: async (debt) => {
        this.debts.set(organizationId, debt);
      },
      appendLedger: async (entries) => {
        this.ledger.push(...entries);
      },
      findEvent: async (source, externalId) => {
        const state = events().find(
          (event) => event.source === source && event.externalId === externalId,
        );
        return state ? UsageEvent.restore(state) : null;
      },
      insertEvent: async (event) => {
        const state = event.toState();
        if (
          this.events.some(
            (existing) =>
              existing.source === state.source && existing.externalId === state.externalId,
          )
        ) {
          return false;
        }
        this.events.push(state);
        return true;
      },
      addToAggregates: async () => undefined,
      pendingReservations: async () =>
        [...this.reservations.values()]
          .filter((state) => state.organizationId === organizationId && state.status === 'PENDING')
          .map((state) => CreditReservation.restore(state)),
      findReservation: async (id) => {
        const state = this.reservations.get(id);
        return state?.organizationId === organizationId ? CreditReservation.restore(state) : null;
      },
      findReservationByKey: async (sourceKey, idempotencyKey) => {
        const state = [...this.reservations.values()].find(
          (candidate) =>
            candidate.sourceKey === sourceKey && candidate.idempotencyKey === idempotencyKey,
        );
        return state ? CreditReservation.restore(state) : null;
      },
      insertReservation: async (reservation) => {
        const state = reservation.toState();
        if (
          [...this.reservations.values()].some(
            (existing) =>
              existing.sourceKey === state.sourceKey &&
              existing.idempotencyKey === state.idempotencyKey,
          )
        ) {
          return false;
        }
        this.reservations.set(state.id, state);
        return true;
      },
      saveReservation: async (reservation) => {
        this.reservations.set(reservation.id, reservation.toState());
      },
      usageSince: async (since) => {
        const recent = events().filter((event) => event.occurredAt >= since);
        const quantityMicroByMeter = new Map<string, number>();
        for (const item of recent.flatMap((event) => event.items)) {
          quantityMicroByMeter.set(
            item.meter,
            (quantityMicroByMeter.get(item.meter) ?? 0) + item.quantityMicro,
          );
        }
        return {
          costMicro: recent.reduce((sum, event) => sum + event.costMicro, 0),
          quantityMicroByMeter,
        };
      },
      recentEvents: async (limit, before) =>
        events()
          .filter((event) => before === null || event.recordedAt < before)
          .toSorted((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime())
          .slice(0, limit),
      ledger: async (limit, before) =>
        this.ledger
          .filter(
            (entry) =>
              entry.organizationId === organizationId &&
              (before === null || entry.createdAt < before),
          )
          .toReversed()
          .slice(0, limit),
      reportPage: async (from, to, groupBy: UsageGrouping, request) => {
        this.lastPageRequest = request;
        const rows = new Map<string, { quantityMicro: number; costMicro: number; lines: number }>();
        for (const event of events().filter(
          (candidate) => candidate.occurredAt >= from && candidate.occurredAt < to,
        )) {
          for (const item of event.items) {
            const key =
              groupBy === 'day'
                ? event.occurredAt.toISOString().slice(0, 10)
                : groupBy === 'meter'
                  ? item.meter
                  : (event.projectId ?? '');
            const row = rows.get(key) ?? {
              quantityMicro: 0,
              costMicro: 0,
              lines: 0,
            };
            row.quantityMicro += item.quantityMicro;
            row.costMicro += item.costMicro;
            row.lines += 1;
            rows.set(key, row);
          }
        }
        return inMemoryPage(
          [...rows.entries()].map(([key, row]) => Object.assign(row, { key })),
          request,
          { keyOf: (row) => [row.key], idOf: (row) => row.key },
        );
      },
    });
  }
}

export class InMemoryAllocations implements AllocationSource {
  credits: CreditAllocation[] = [];
  meters: MeterInclusion[] = [];

  async allocations() {
    return { credits: [...this.credits], meters: [...this.meters] };
  }
}

export class InMemoryOrganizations implements OrganizationDirectory, PersonResolver {
  readonly organizations = new Set<string>();
  readonly members = new Map<string, string[]>();
  readonly people = new Map<string, Person>();

  async membership(
    organizationId: string,
    accountId: string,
  ): Promise<OrganizationMembership | null> {
    if (!this.organizations.has(organizationId)) {
      return null;
    }
    return { permissions: this.members.get(`${organizationId}:${accountId}`) ?? null };
  }

  async resolve(sessionToken: string) {
    return this.people.get(sessionToken) ?? null;
  }
}

export class JsonHasher implements PayloadHasher {
  hash(value: unknown) {
    return JSON.stringify(value);
  }
}
