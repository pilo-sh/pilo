import { eq, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { OrganizationLogoStore, StoredLogo } from '../application/organizations.types.js';
import type { LogoContentType } from '../domain/organizations.types.js';
import { TENANT_SETTING_NAMES } from './organizations.constants.js';
import { organizationLogos } from './organizations.schema.js';

// Uploaded logos in PostgreSQL (ADR-026 § 2): one row per organization, in its application.
export class PostgresOrganizationLogoStore implements OrganizationLogoStore {
  constructor(private readonly db: Database) {}

  async replace(organizationId: string, logo: StoredLogo): Promise<void> {
    const values = { ...logo, organizationId };
    await this.db
      .insert(organizationLogos)
      .values(values)
      .onConflictDoUpdate({ target: organizationLogos.organizationId, set: logo });
  }

  async remove(organizationId: string): Promise<void> {
    await this.db
      .delete(organizationLogos)
      .where(eq(organizationLogos.organizationId, organizationId));
  }

  async findPresented(logoId: string): Promise<StoredLogo | null> {
    // The setting is local to this transaction: it never shows the row to another query.
    const [row] = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config(${TENANT_SETTING_NAMES.presentedLogoId}, ${logoId}, true)`,
      );
      return tx.select().from(organizationLogos).where(eq(organizationLogos.id, logoId));
    });
    return row
      ? {
          id: row.id,
          contentType: row.contentType as LogoContentType,
          bytes: row.bytes,
          digest: row.digest,
          createdAt: row.createdAt,
        }
      : null;
  }
}
