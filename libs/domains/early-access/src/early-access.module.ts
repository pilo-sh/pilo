import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo-platform/rate-limit';
import { DescribeEarlyAccessProject } from './application/describe-early-access-project.js';
import {
  EARLY_ACCESS_REQUEST_REPOSITORY,
  REFERRAL_CODE_GENERATOR,
} from './application/early-access.constants.js';
import type {
  EarlyAccessRequestRepository,
  ReferralCodeGenerator,
} from './application/early-access.types.js';
import { RequestEarlyAccess } from './application/request-early-access.js';
import { DrizzleEarlyAccessRequestRepository } from './infrastructure/drizzle-early-access-request.repository.js';
import { RandomReferralCodeGenerator } from './infrastructure/random-referral-code.generator.js';
import { EarlyAccessRequestsController } from './presentation/http/early-access-requests.controller.js';

// Use cases stay framework-free: they are wired here with factories.
@Module({
  controllers: [EarlyAccessRequestsController],
  providers: [
    {
      provide: EARLY_ACCESS_REQUEST_REPOSITORY,
      useFactory: (db: Database) => new DrizzleEarlyAccessRequestRepository(db),
      inject: [DATABASE],
    },
    { provide: REFERRAL_CODE_GENERATOR, useClass: RandomReferralCodeGenerator },
    {
      provide: RequestEarlyAccess,
      useFactory: (
        requests: EarlyAccessRequestRepository,
        rateLimiter: RateLimiter,
        referralCodes: ReferralCodeGenerator,
      ) => new RequestEarlyAccess(requests, rateLimiter, referralCodes),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY, RATE_LIMITER, REFERRAL_CODE_GENERATOR],
    },
    {
      provide: DescribeEarlyAccessProject,
      useFactory: (requests: EarlyAccessRequestRepository, rateLimiter: RateLimiter) =>
        new DescribeEarlyAccessProject(requests, rateLimiter),
      inject: [EARLY_ACCESS_REQUEST_REPOSITORY, RATE_LIMITER],
    },
  ],
})
export class EarlyAccessModule {}
