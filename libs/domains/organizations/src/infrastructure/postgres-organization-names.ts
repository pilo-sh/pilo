import { eq } from 'drizzle-orm';
import { type Database, withTenantContext } from '@pilo/database';
import { organizations } from './organizations.schema.js';

// An organization's name, for what the application tells its admins (#544); null for a personal
// space, which has none, and for an unknown one. Read across organizations, like the admin
// listing (docs/SECURITY.md → Cross-tenant operations).
export class PostgresOrganizationNames {
  constructor(private readonly db: Database) {}

  nameOf(organizationId: string): Promise<string | null> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const [row] = await tx
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, organizationId));
      return row?.name ?? null;
    });
  }
}
