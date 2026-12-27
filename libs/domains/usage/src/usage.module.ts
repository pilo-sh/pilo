import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { CreditsEngine } from './application/credits-engine.js';
import { DefineMeter } from './application/define-meter.js';
import { GetMyCredits } from './application/get-my-credits.js';
import { GetOrganizationCredits } from './application/get-organization-credits.js';
import { GetReservation } from './application/get-reservation.js';
import { GetSourceCredits } from './application/get-source-credits.js';
import { GetUsageReport } from './application/get-usage-report.js';
import { GetUsageSettings } from './application/get-usage-settings.js';
import { GrantCredits } from './application/grant-credits.js';
import { LinkSourceCredential } from './application/link-source-credential.js';
import { ListLedger } from './application/list-ledger.js';
import { ListUsageEvents } from './application/list-usage-events.js';
import { ListMeters } from './application/list-meters.js';
import { ListPricingVersions } from './application/list-pricing-versions.js';
import { ListSources } from './application/list-sources.js';
import { OrganizationAccess } from './application/organization-access.js';
import { PublishPricingVersion } from './application/publish-pricing-version.js';
import { RecordUsageEvent } from './application/record-usage-event.js';
import { RegisterSource } from './application/register-source.js';
import { ReleaseReservation } from './application/release-reservation.js';
import { ReserveCredits } from './application/reserve-credits.js';
import { SettleReservation } from './application/settle-reservation.js';
import { UnlinkSourceCredential } from './application/unlink-source-credential.js';
import { UpdateMeter } from './application/update-meter.js';
import { UpdateSource } from './application/update-source.js';
import { UpdateUsageSettings } from './application/update-usage-settings.js';
import {
  ALLOCATION_SOURCE,
  CREDITS_STORE,
  METER_REPOSITORY,
  PAYLOAD_HASHER,
  PRICING_VERSION_REPOSITORY,
  USAGE_CREDENTIAL_DIRECTORY,
  USAGE_ORGANIZATION_DIRECTORY,
  USAGE_PERSON_RESOLVER,
  USAGE_SETTINGS_REPOSITORY,
  USAGE_SOURCE_REPOSITORY,
} from './application/usage.constants.js';
import type {
  AllocationSource,
  CredentialDirectory,
  CreditsStore,
  MeterRepository,
  OrganizationDirectory,
  PayloadHasher,
  PersonResolver,
  PricingVersionRepository,
  UsageSettingsRepository,
  UsageSourceRepository,
} from './application/usage.types.js';
import { CryptoPayloadHasher } from './infrastructure/crypto-payload-hasher.js';
import { PostgresCreditsStore } from './infrastructure/postgres-credits.store.js';
import { USAGE_EVENT_WRITER } from './infrastructure/usage.constants.js';
import type { UsageEventWriter } from './infrastructure/usage.types.js';
import { PostgresMeterRepository } from './infrastructure/postgres-meter.repository.js';
import { PostgresPricingVersionRepository } from './infrastructure/postgres-pricing-version.repository.js';
import { PostgresUsageSettingsRepository } from './infrastructure/postgres-usage-settings.repository.js';
import { PostgresUsageSourceRepository } from './infrastructure/postgres-usage-source.repository.js';
import { CreditsAdminController } from './presentation/http/credits-admin.controller.js';
import { CreditBalanceController } from './presentation/http/credit-balance.controller.js';
import { CreditReservationsController } from './presentation/http/credit-reservations.controller.js';
import { CreditsController } from './presentation/http/credits.controller.js';
import { UsageAdminController } from './presentation/http/usage-admin.controller.js';
import { UsageEventsController } from './presentation/http/usage-events.controller.js';

// Use cases stay framework-free: they are wired here with factories. USAGE_PERSON_RESOLVER
// (identity), USAGE_ORGANIZATION_DIRECTORY (organizations), ALLOCATION_SOURCE (catalog) and
// USAGE_CREDENTIAL_DIRECTORY (api-keys) are provided by apps/api bridges.
@Module({
  controllers: [
    UsageAdminController,
    CreditsAdminController,
    UsageEventsController,
    CreditsController,
    CreditReservationsController,
    CreditBalanceController,
  ],
  providers: [
    {
      provide: METER_REPOSITORY,
      useFactory: (db: Database) => new PostgresMeterRepository(db),
      inject: [DATABASE],
    },
    {
      provide: USAGE_SOURCE_REPOSITORY,
      useFactory: (db: Database) => new PostgresUsageSourceRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PRICING_VERSION_REPOSITORY,
      useFactory: (db: Database) => new PostgresPricingVersionRepository(db),
      inject: [DATABASE],
    },
    {
      provide: USAGE_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresUsageSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: CREDITS_STORE,
      useFactory: (db: Database, events: UsageEventWriter) => new PostgresCreditsStore(db, events),
      inject: [DATABASE, USAGE_EVENT_WRITER],
    },
    { provide: PAYLOAD_HASHER, useFactory: () => new CryptoPayloadHasher() },
    {
      provide: OrganizationAccess,
      useFactory: (persons: PersonResolver, organizations: OrganizationDirectory) =>
        new OrganizationAccess(persons, organizations),
      inject: [USAGE_PERSON_RESOLVER, USAGE_ORGANIZATION_DIRECTORY],
    },
    {
      provide: CreditsEngine,
      useFactory: (allocations: AllocationSource, settings: UsageSettingsRepository) =>
        new CreditsEngine(allocations, settings),
      inject: [ALLOCATION_SOURCE, USAGE_SETTINGS_REPOSITORY],
    },
    {
      provide: DefineMeter,
      useFactory: (meters: MeterRepository) => new DefineMeter(meters),
      inject: [METER_REPOSITORY],
    },
    {
      provide: ListMeters,
      useFactory: (meters: MeterRepository) => new ListMeters(meters),
      inject: [METER_REPOSITORY],
    },
    {
      provide: UpdateMeter,
      useFactory: (meters: MeterRepository) => new UpdateMeter(meters),
      inject: [METER_REPOSITORY],
    },
    {
      provide: RegisterSource,
      useFactory: (sources: UsageSourceRepository) => new RegisterSource(sources),
      inject: [USAGE_SOURCE_REPOSITORY],
    },
    {
      provide: ListSources,
      useFactory: (sources: UsageSourceRepository) => new ListSources(sources),
      inject: [USAGE_SOURCE_REPOSITORY],
    },
    {
      provide: UpdateSource,
      useFactory: (sources: UsageSourceRepository) => new UpdateSource(sources),
      inject: [USAGE_SOURCE_REPOSITORY],
    },
    {
      provide: LinkSourceCredential,
      useFactory: (sources: UsageSourceRepository, credentials: CredentialDirectory) =>
        new LinkSourceCredential(sources, credentials),
      inject: [USAGE_SOURCE_REPOSITORY, USAGE_CREDENTIAL_DIRECTORY],
    },
    {
      provide: UnlinkSourceCredential,
      useFactory: (sources: UsageSourceRepository) => new UnlinkSourceCredential(sources),
      inject: [USAGE_SOURCE_REPOSITORY],
    },
    {
      provide: PublishPricingVersion,
      useFactory: (versions: PricingVersionRepository, meters: MeterRepository) =>
        new PublishPricingVersion(versions, meters),
      inject: [PRICING_VERSION_REPOSITORY, METER_REPOSITORY],
    },
    {
      provide: ListPricingVersions,
      useFactory: (versions: PricingVersionRepository) => new ListPricingVersions(versions),
      inject: [PRICING_VERSION_REPOSITORY],
    },
    {
      provide: GetUsageSettings,
      useFactory: (settings: UsageSettingsRepository) => new GetUsageSettings(settings),
      inject: [USAGE_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateUsageSettings,
      useFactory: (settings: UsageSettingsRepository) => new UpdateUsageSettings(settings),
      inject: [USAGE_SETTINGS_REPOSITORY],
    },
    {
      provide: GetOrganizationCredits,
      useFactory: (access: OrganizationAccess, store: CreditsStore, engine: CreditsEngine) =>
        new GetOrganizationCredits(access, store, engine),
      inject: [OrganizationAccess, CREDITS_STORE, CreditsEngine],
    },
    {
      provide: GetMyCredits,
      useFactory: (access: OrganizationAccess, credits: GetOrganizationCredits) =>
        new GetMyCredits(access, credits),
      inject: [OrganizationAccess, GetOrganizationCredits],
    },
    {
      provide: GetSourceCredits,
      useFactory: (sources: UsageSourceRepository, credits: GetOrganizationCredits) =>
        new GetSourceCredits(sources, credits),
      inject: [USAGE_SOURCE_REPOSITORY, GetOrganizationCredits],
    },
    {
      provide: GrantCredits,
      useFactory: (access: OrganizationAccess, store: CreditsStore, engine: CreditsEngine) =>
        new GrantCredits(access, store, engine),
      inject: [OrganizationAccess, CREDITS_STORE, CreditsEngine],
    },
    {
      provide: ListLedger,
      useFactory: (access: OrganizationAccess, store: CreditsStore) =>
        new ListLedger(access, store),
      inject: [OrganizationAccess, CREDITS_STORE],
    },
    {
      provide: ListUsageEvents,
      useFactory: (access: OrganizationAccess, store: CreditsStore) =>
        new ListUsageEvents(access, store),
      inject: [OrganizationAccess, CREDITS_STORE],
    },
    {
      provide: GetUsageReport,
      useFactory: (access: OrganizationAccess, store: CreditsStore) =>
        new GetUsageReport(access, store),
      inject: [OrganizationAccess, CREDITS_STORE],
    },
    {
      provide: ReserveCredits,
      useFactory: (
        access: OrganizationAccess,
        sources: UsageSourceRepository,
        store: CreditsStore,
        engine: CreditsEngine,
        hasher: PayloadHasher,
      ) => new ReserveCredits({ access, sources, store, engine, hasher }),
      inject: [
        OrganizationAccess,
        USAGE_SOURCE_REPOSITORY,
        CREDITS_STORE,
        CreditsEngine,
        PAYLOAD_HASHER,
      ],
    },
    {
      provide: GetReservation,
      useFactory: (sources: UsageSourceRepository, store: CreditsStore) =>
        new GetReservation(sources, store),
      inject: [USAGE_SOURCE_REPOSITORY, CREDITS_STORE],
    },
    {
      provide: SettleReservation,
      useFactory: (sources: UsageSourceRepository, store: CreditsStore) =>
        new SettleReservation(sources, store),
      inject: [USAGE_SOURCE_REPOSITORY, CREDITS_STORE],
    },
    {
      provide: ReleaseReservation,
      useFactory: (sources: UsageSourceRepository, store: CreditsStore) =>
        new ReleaseReservation(sources, store),
      inject: [USAGE_SOURCE_REPOSITORY, CREDITS_STORE],
    },
    {
      provide: RecordUsageEvent,
      useFactory: (
        access: OrganizationAccess,
        sources: UsageSourceRepository,
        meters: MeterRepository,
        pricing: PricingVersionRepository,
        store: CreditsStore,
        engine: CreditsEngine,
        hasher: PayloadHasher,
      ) => new RecordUsageEvent({ access, sources, meters, pricing, store, engine, hasher }),
      inject: [
        OrganizationAccess,
        USAGE_SOURCE_REPOSITORY,
        METER_REPOSITORY,
        PRICING_VERSION_REPOSITORY,
        CREDITS_STORE,
        CreditsEngine,
        PAYLOAD_HASHER,
      ],
    },
  ],
})
export class UsageModule {}
