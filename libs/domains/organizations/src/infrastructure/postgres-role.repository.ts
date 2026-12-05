import { asc, eq, sql } from 'drizzle-orm';
import {
  type Database,
  foreignKeyViolationConstraint,
  uniqueViolationConstraint,
  withTenantContext,
} from '@pilo/database';
import type {
  RoleMemberCount,
  RoleRepository,
  RoleWriteResult,
} from '../application/organizations.types.js';
import type { RoleScope } from '../domain/organizations.types.js';
import type { Role } from '../domain/role.js';
import { ORGANIZATIONS_CONSTRAINTS } from './organizations.constants.js';
import { toRole } from './organizations.mapping.js';
import { organizationMemberships, roles } from './organizations.schema.js';

// Roles are instance data, not tenant-owned: no row level security.
export class PostgresRoleRepository implements RoleRepository {
  constructor(private readonly db: Database) {}

  async list(scope?: RoleScope): Promise<Role[]> {
    const rows = await this.db
      .select()
      .from(roles)
      .where(scope === undefined ? undefined : eq(roles.scope, scope))
      .orderBy(asc(roles.scope), asc(roles.createdAt), asc(roles.name));
    return rows.map(toRole);
  }

  async findById(id: string): Promise<Role | null> {
    const [row] = await this.db.select().from(roles).where(eq(roles.id, id));
    return row ? toRole(row) : null;
  }

  insert(role: Role): Promise<RoleWriteResult> {
    return this.write(() => this.db.insert(roles).values(role.toState()));
  }

  save(role: Role): Promise<RoleWriteResult> {
    const { id, name, permissions, updatedAt } = role.toState();
    return this.write(() =>
      this.db.update(roles).set({ name, permissions, updatedAt }).where(eq(roles.id, id)),
    );
  }

  memberCounts(): Promise<RoleMemberCount[]> {
    return withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({
          roleId: organizationMemberships.roleId,
          members: sql<number>`count(*)::int`,
        })
        .from(organizationMemberships)
        .groupBy(organizationMemberships.roleId),
    );
  }

  async delete(id: string): Promise<'deleted' | 'in_use'> {
    try {
      await this.db.delete(roles).where(eq(roles.id, id));
      return 'deleted';
    } catch (error) {
      // Foreign keys check memberships of every organization, regardless of row level security.
      if (foreignKeyViolationConstraint(error) !== undefined) {
        return 'in_use';
      }
      throw error;
    }
  }

  private async write(query: () => Promise<unknown>): Promise<RoleWriteResult> {
    try {
      await query();
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === ORGANIZATIONS_CONSTRAINTS.uniqueRoleName) {
        return 'name_taken';
      }
      throw error;
    }
  }
}
