import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Pool } from 'pg';
import type { DatabaseConfig } from '@pilo-platform/config';
import { createDatabaseConnection } from '@pilo-platform/database';
import {
  AUDIT_LOG,
  AUDIT_POOL,
  AUDIT_POOL_MAX,
  AUDIT_RECORD_TIMEOUT_MS,
} from './audit.constants.js';
import { PostgresAuditLog } from './postgres-audit-log.js';

// The audit writes through its own small pool, with a bounded connection wait (ADR-013 § 10).
@Global()
@Module({})
export class AuditModule implements OnApplicationShutdown {
  constructor(@Inject(AUDIT_POOL) private readonly pool: Pool) {}

  static forRoot(database: DatabaseConfig): DynamicModule {
    const connection = createDatabaseConnection(
      { ...database, poolMax: AUDIT_POOL_MAX },
      { connectionTimeoutMs: AUDIT_RECORD_TIMEOUT_MS },
    );
    return {
      module: AuditModule,
      providers: [
        { provide: AUDIT_POOL, useValue: connection.pool },
        { provide: AUDIT_LOG, useValue: new PostgresAuditLog(connection.db) },
      ],
      exports: [AUDIT_LOG],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
