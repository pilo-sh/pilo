import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { PostgresRateLimiter } from './postgres-rate-limiter.js';
import { RATE_LIMITER } from './rate-limit.constants.js';

@Global()
@Module({
  providers: [
    {
      provide: RATE_LIMITER,
      useFactory: (db: Database) => new PostgresRateLimiter(db),
      inject: [DATABASE],
    },
  ],
  exports: [RATE_LIMITER],
})
export class RateLimitModule {}
