import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { AUDIT_LOG } from './audit.constants.js';
import { PostgresAuditLog } from './postgres-audit-log.js';

@Global()
@Module({
  providers: [
    {
      provide: AUDIT_LOG,
      useFactory: (db: Database) => new PostgresAuditLog(db),
      inject: [DATABASE],
    },
  ],
  exports: [AUDIT_LOG],
})
export class AuditModule {}
