import {
  DeclineEarlyAccessRequest,
  DeleteEarlyAccessRequest,
} from './application/decline-early-access-request.js';
import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import { AddEarlyAccessProfile } from './application/add-early-access-profile.js';
import { DescribeEarlyAccessProject } from './application/describe-early-access-project.js';
import {
  EARLY_ACCESS_GRANTER,
  EARLY_ACCESS_INVITATION_NOTIFIER,
  EARLY_ACCESS_PROFILE_REPOSITORY,
  EARLY_ACCESS_REQUEST_REPOSITORY,
  EARLY_ACCESS_SETTINGS_REPOSITORY,
  REFERRAL_CODE_GENERATOR,
} from './application/early-access.constants.js';
import type {
  EarlyAccessGranter,
  EarlyAccessInvitationNotifier,
  EarlyAccessProfileRepository,
  EarlyAccessRequestRepository,
  EarlyAccessSettingsRepository,
  ReferralCodeGenerator,
} from './application/early-access.types.js';
import { GetEarlyAccessSettings } from './application/get-early-access-settings.js';
import { InviteEarlyAccessRequest } from './application/invite-early-access-request.js';
import { GetEarlyAccessStatus } from './application/get-early-access-status.js';
import { IsEarlyAccessInvited } from './application/is-early-access-invited.js';
import { ListEarlyAccessProfiles } from './application/list-early-access-profiles.js';
import { ListEarlyAccessRequests } from './application/list-early-access-requests.js';
import { RemoveEarlyAccessProfile } from './application/remove-early-access-profile.js';
import { RequestEarlyAccess } from './application/request-early-access.js';
import { UpdateEarlyAccessSettings } from './application/update-early-access-settings.js';
import { PostgresEarlyAccessProfileRepository } from './infrastructure/postgres-early-access-profile.repository.js';
import { PostgresEarlyAccessRequestRepository } from './infrastructure/postgres-early-access-request.repository.js';
import { PostgresEarlyAccessSettingsRepository } from './infrastructure/postgres-early-access-settings.repository.js';
import { RandomReferralCodeGenerator } from './infrastructure/random-referral-code.generator.js';
import { EarlyAccessAdminController } from './presentation/http/early-access-admin.controller.js';
import { EarlyAccessRequestsController } from './presentation/http/early-access-requests.controller.js';

// Use cases stay framework-free: they are wired here with factories. EARLY_ACCESS_GRANTER and
// EARLY_ACCESS_INVITATION_NOTIFIER come from the composition root (apps/api/src/bridges).
// Global: identity asks IsEarlyAccessInvited at sign-up, and GetEarlyAccessStatus at each
// sign-in and session read, through a bridge.
@Global()
@Module({
  controllers: [EarlyAccessRequestsController, EarlyAccessAdminController],
  providers: [
    {
      provide: EARLY_ACCESS_REQUEST_REPOSITORY,
      useFactory: (db: Database) => new PostgresEarlyAccessRequestRepository(db),
      inject: [DATABASE],
    },
    {
      provide: EARLY_ACCESS_PROFILE_REPOSITORY,
      useFactory: (db: Database) => new PostgresEarlyAccessProfileRepository(db),
      inject: [DATABASE],
    },
    {
      provide: EARLY_ACCESS_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresEarlyAccessSettingsRepository(db),
      inject: [DATABASE],
    },
    { provide: REFERRAL_CODE_GENERATOR, useClass: RandomReferralCodeGenerator },
    {
      provide: RequestEarlyAccess,
      useFactory: (
        requests: EarlyAccessRequestRepository,
        profiles: EarlyAccessProfileRepository,
        settings: EarlyAccessSettingsRepository,
        rateLimiter: RateLimiter,
        referralCodes: ReferralCodeGenerator,
      ) => new RequestEarlyAccess(requests, profiles, settings, rateLimiter, referralCodes),
      inject: [
        EARLY_ACCESS_REQUEST_REPOSITORY,
        EARLY_ACCESS_PROFILE_REPOSITORY,
        EARLY_ACCESS_SETTINGS_REPOSITORY,
        RATE_LIMITER,
        REFERRAL_CODE_GENERATOR,
      ],
    },
    {
      provide: DescribeEarlyAccessProject,
      useFactory: (
        requests: EarlyAccessRequestRepository,
        settings: EarlyAccessSettingsRepository,
        rateLimiter: RateLimiter,
      ) => new DescribeEarlyAccessProject(requests, settings, rateLimiter),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY, EARLY_ACCESS_SETTINGS_REPOSITORY, RATE_LIMITER],
    },
    {
      provide: AddEarlyAccessProfile,
      useFactory: (profiles: EarlyAccessProfileRepository) => new AddEarlyAccessProfile(profiles),
      inject: [EARLY_ACCESS_PROFILE_REPOSITORY],
    },
    {
      provide: ListEarlyAccessRequests,
      useFactory: (requests: EarlyAccessRequestRepository) => new ListEarlyAccessRequests(requests),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY],
    },
    {
      provide: InviteEarlyAccessRequest,
      useFactory: (
        requests: EarlyAccessRequestRepository,
        settings: EarlyAccessSettingsRepository,
        granter: EarlyAccessGranter,
        notifier: EarlyAccessInvitationNotifier,
      ) => new InviteEarlyAccessRequest(requests, settings, granter, notifier),
      inject: [
        EARLY_ACCESS_REQUEST_REPOSITORY,
        EARLY_ACCESS_SETTINGS_REPOSITORY,
        EARLY_ACCESS_GRANTER,
        EARLY_ACCESS_INVITATION_NOTIFIER,
      ],
    },
    {
      provide: DeclineEarlyAccessRequest,
      useFactory: (requests: EarlyAccessRequestRepository) =>
        new DeclineEarlyAccessRequest(requests),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY],
    },
    {
      provide: DeleteEarlyAccessRequest,
      useFactory: (requests: EarlyAccessRequestRepository) =>
        new DeleteEarlyAccessRequest(requests),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY],
    },
    {
      provide: GetEarlyAccessStatus,
      useFactory: (requests: EarlyAccessRequestRepository) => new GetEarlyAccessStatus(requests),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY],
    },
    {
      provide: IsEarlyAccessInvited,
      useFactory: (requests: EarlyAccessRequestRepository) => new IsEarlyAccessInvited(requests),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY],
    },
    {
      provide: ListEarlyAccessProfiles,
      useFactory: (profiles: EarlyAccessProfileRepository) => new ListEarlyAccessProfiles(profiles),
      inject: [EARLY_ACCESS_PROFILE_REPOSITORY],
    },
    {
      provide: RemoveEarlyAccessProfile,
      useFactory: (profiles: EarlyAccessProfileRepository) =>
        new RemoveEarlyAccessProfile(profiles),
      inject: [EARLY_ACCESS_PROFILE_REPOSITORY],
    },
    {
      provide: GetEarlyAccessSettings,
      useFactory: (settings: EarlyAccessSettingsRepository) => new GetEarlyAccessSettings(settings),
      inject: [EARLY_ACCESS_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateEarlyAccessSettings,
      useFactory: (settings: EarlyAccessSettingsRepository) =>
        new UpdateEarlyAccessSettings(settings),
      inject: [EARLY_ACCESS_SETTINGS_REPOSITORY],
    },
  ],
  exports: [GetEarlyAccessStatus, IsEarlyAccessInvited],
})
export class EarlyAccessModule {}
