import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Pool } from 'pg';
import type { DatabaseConfig } from '@pilo-platform/config';
import { createDatabaseConnection } from './database.js';

export const DATABASE = Symbol('DATABASE');
export const DATABASE_POOL = Symbol('DATABASE_POOL');

@Global()
@Module({})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  static forRoot(config: DatabaseConfig): DynamicModule {
    const connection = createDatabaseConnection(config);
    return {
      module: DatabaseModule,
      providers: [
        { provide: DATABASE_POOL, useValue: connection.pool },
        { provide: DATABASE, useValue: connection.db },
      ],
      exports: [DATABASE, DATABASE_POOL],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
