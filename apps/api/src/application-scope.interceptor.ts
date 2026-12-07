import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { DEFAULT_APPLICATION_ID, runInApplication } from '@pilo/database';

// Runs every route handler for its application (#324), so that each query it makes is scoped to
// that application by row level security. Every route acts for the default application until a
// credential names another one (API keys, then the console's admins).
@Injectable()
export class ApplicationScopeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return new Observable((subscriber) =>
      runInApplication(DEFAULT_APPLICATION_ID, () => next.handle().subscribe(subscriber)),
    );
  }
}
