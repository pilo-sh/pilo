import { runInApplication } from '@pilo/database';
import type { ApplicationScope } from '../application/admins.types.js';

// The application's scope the database reads for row level security, set for the work only.
export class RowLevelApplicationScope implements ApplicationScope {
  run<T>(applicationId: string, work: () => Promise<T>): Promise<T> {
    return runInApplication(applicationId, work);
  }
}
