import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { Observable } from 'rxjs';
import { DEFAULT_APPLICATION_ID, runInApplication } from '@pilo/database';
import { APPLICATION_ID_LOCAL } from '@pilo/http';

// Runs every route handler for its application (#324), so that each query it makes is scoped to
// that application by row level security: the one its API key belongs to (InstanceAuthGuard),
// the default application for every other route until the console's admins name one (#326).
@Injectable()
export class ApplicationScopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const named: unknown = context.switchToHttp().getResponse<Response>().locals?.[
      APPLICATION_ID_LOCAL
    ];
    const applicationId = typeof named === 'string' ? named : DEFAULT_APPLICATION_ID;
    return new Observable((subscriber) =>
      runInApplication(applicationId, () => next.handle().subscribe(subscriber)),
    );
  }
}
