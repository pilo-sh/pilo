import { type BeforeApplicationShutdown, Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Pool } from 'pg';
import { DATABASE_POOL, isDatabaseReachable } from '@pilo-platform/database';
import { ApiErrorResponses, HttpError } from '@pilo-platform/http';
import { PublicRoute } from './service-auth.guard.js';

const OK_SCHEMA = {
  type: 'object',
  properties: { status: { type: 'string', const: 'ok' } },
} as const;

@ApiTags('Health')
@PublicRoute()
@Controller('health')
export class HealthController implements BeforeApplicationShutdown {
  private shuttingDown = false;

  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness: the process is running' })
  @ApiResponse({ status: 200, schema: OK_SCHEMA })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: the API can serve traffic (PostgreSQL reachable)' })
  @ApiResponse({ status: 200, schema: OK_SCHEMA })
  @ApiErrorResponses(503)
  async ready(): Promise<{ status: 'ok' }> {
    if (this.shuttingDown) {
      throw new HttpError(503, 'NOT_READY', 'Shutting down');
    }
    if (!(await isDatabaseReachable(this.pool))) {
      throw new HttpError(503, 'NOT_READY', 'Database unreachable');
    }
    return { status: 'ok' };
  }

  // First step of the graceful shutdown (docs/DEPLOY.md): report unready before closing.
  beforeApplicationShutdown(): void {
    this.shuttingDown = true;
  }
}
