import type { ApplicationDataPurger, PurgedApplicationData } from '@pilo/admins';
import { type DatabaseTransaction, purgeApplicationRows } from '@pilo/database';
import { removeApplicationJobs } from '@pilo/jobs';

// Deleting an application (ADR-022 § 5, #384) removes what every domain holds for it, in the
// admins domain's own transaction. No domain reaches into another's tables for that: the rows
// are found by the database library, from the catalog (every table carrying `application_id`),
// and the jobs by the job queue's library. The application and what it owns go together or not
// at all.
export class DatabaseApplicationData implements ApplicationDataPurger {
  async purge(tx: DatabaseTransaction, applicationId: string): Promise<PurgedApplicationData> {
    const rows = await purgeApplicationRows(tx, applicationId);
    const jobs = await removeApplicationJobs(tx, applicationId);
    return { rows, jobs };
  }
}
