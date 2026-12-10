import { asc, eq } from 'drizzle-orm';
import { runInApplication, scopedApplicationId } from './application-scope.js';
import { applications } from './applications.schema.js';
import type { ApplicationFailure, Database } from './database.types.js';

// The application a row belongs to stays in persistence (#324): a repository restores a domain
// object from a row without it, so it never reaches a domain state, an event or a response.
export function withoutApplication<Row extends { applicationId: string }>({
  applicationId: _applicationId,
  ...rest
}: Row): Omit<Row, 'applicationId'> {
  return rest;
}

// The name of the application the current request or job acts for; null outside any.
export async function scopedApplicationName(db: Database): Promise<string | null> {
  const applicationId = scopedApplicationId();
  if (applicationId === undefined) {
    return null;
  }
  const [row] = await db
    .select({ name: applications.name })
    .from(applications)
    .where(eq(applications.id, applicationId));
  return row?.name ?? null;
}

// Runs instance-wide work (a worker's periodic sweep) once for each application, in its scope,
// one after the other (#324). An application whose work fails does not stop the others: its
// failure is returned.
export async function forEachApplication(
  db: Database,
  work: (applicationId: string) => Promise<void>,
): Promise<ApplicationFailure[]> {
  const rows = await db
    .select({ id: applications.id })
    .from(applications)
    .orderBy(asc(applications.id));
  const failed: ApplicationFailure[] = [];
  for (const { id } of rows) {
    try {
      // One application after the other: a sweep must not hold a connection per application.
      // oxlint-disable-next-line no-await-in-loop
      await runInApplication(id, () => work(id));
    } catch (error) {
      failed.push({ applicationId: id, error });
    }
  }
  return failed;
}
