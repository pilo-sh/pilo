import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Pool } from 'pg';
import { DATABASE_POOL, isDatabaseReachable } from '@pilo/database';
import { WORKER_HEALTH_PATHS, WORKER_HEALTH_PORT } from './worker.constants.js';
import type { WorkerHealthStatus } from './worker.types.js';

function answer(response: ServerResponse, statusCode: number, body?: WorkerHealthStatus): void {
  response.writeHead(statusCode, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
  response.end(body ? JSON.stringify(body) : undefined);
}

// Liveness and readiness of the worker over HTTP, for platforms that health-check that way
// (#316, docs/DEPLOY.md → Health). Two paths only: the worker has no other ingress.
@Injectable()
export class WorkerHealthServer
  implements OnApplicationBootstrap, BeforeApplicationShutdown, OnApplicationShutdown
{
  private readonly server: Server = createServer((request, response) => {
    void this.handle(request, response);
  });
  private shuttingDown = false;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Inject(WORKER_HEALTH_PORT) private readonly port: number,
  ) {}

  // The port actually bound (useful when the configuration asks for 0).
  get boundPort(): number {
    return (this.server.address() as AddressInfo).port;
  }

  async onApplicationBootstrap(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, () => {
        this.server.off('error', reject);
        resolve();
      });
    });
  }

  // First step of the graceful shutdown (docs/DEPLOY.md): report unready before closing.
  beforeApplicationShutdown(): void {
    this.shuttingDown = true;
  }

  async onApplicationShutdown(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      answer(response, 404);
      return;
    }
    if (request.url === WORKER_HEALTH_PATHS.live) {
      answer(response, 200, { status: 'ok' });
      return;
    }
    if (request.url === WORKER_HEALTH_PATHS.ready) {
      const ready = !this.shuttingDown && (await isDatabaseReachable(this.pool));
      answer(response, ready ? 200 : 503, { status: ready ? 'ok' : 'unavailable' });
      return;
    }
    answer(response, 404);
  }
}
