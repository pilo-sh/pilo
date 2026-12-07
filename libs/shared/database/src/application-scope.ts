import { APPLICATION_SCOPE } from './database.constants.js';

// The application the current request or job acts for (#324). The pool sets it on every
// connection it hands out (database.ts), so that row level security applies to every query,
// in a transaction or not, without passing the application through domain code.

export function runInApplication<T>(applicationId: string, work: () => T): T {
  return APPLICATION_SCOPE.run(applicationId, work);
}

export function scopedApplicationId(): string | undefined {
  return APPLICATION_SCOPE.getStore();
}
