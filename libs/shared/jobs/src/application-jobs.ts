import { sql } from 'drizzle-orm';
import type { DatabaseExecutor } from '@pilo/database';
import { JOB_APPLICATION_KEY, JOBS_TABLE } from './jobs.constants.js';

// Removes the jobs enqueued for an application, whatever their queue and state (#384): queued,
// delayed, retrying and finished ones. A job carries its application in its data (enqueue), and
// the default application's jobs carry none: they are never removed here. Runs on the caller's
// connection, so that it belongs to the transaction that deletes the application. Returns the
// number of jobs removed.
export async function removeApplicationJobs(
  db: DatabaseExecutor,
  applicationId: string,
): Promise<number> {
  const removed = await db.execute(
    sql`delete from ${sql.raw(JOBS_TABLE)} where data ->> ${JOB_APPLICATION_KEY} = ${applicationId}`,
  );
  return removed.rowCount ?? 0;
}
