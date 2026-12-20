import { asc, eq, sql, type SQL } from 'drizzle-orm';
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
import { OWNER_ROLE_KEY } from '../domain/organizations.constants.js';
import type { RoleScope } from '../domain/organizations.types.js';
import type { Role } from '../domain/role.js';
import { ORGANIZATIONS_CONSTRAINTS } from './organizations.constants.js';
import { toRole } from './organizations.mapping.js';
import { organizationMemberships, roles } from './organizations.schema.js';

// For an owner's row, the custom permissions the application's roles hold, which the owner holds
// too (#473); empty for any other role. Row level security keeps it to the current application.
export function customPermissionsOfApplication(): SQL<string[]> {
  return sql<string[]>`case when ${roles.key} = ${OWNER_ROLE_KEY} then (
    select coalesce(array_agg(distinct granted.permission), '{}'::text[])
    from ${roles} as application_roles
    cross join lateral unnest(application_roles.permissions) as granted(permission)
    where position(':' in granted.permission) > 0
  ) else '{}'::text[] end`;
}

// Roles are instance data, not tenant-owned: no row level security.
export class PostgresRoleRepository implements RoleRepository {
  constructor(private readonly db: Database) {}

  async list(scope?: RoleScope): Promise<Role[]> {
    const rows = await this.db
      .select({ role: roles, customOfApplication: customPermissionsOfApplication() })
      .from(roles)
      .where(scope === undefined ? undefined : eq(roles.scope, scope))
      .orderBy(asc(roles.scope), asc(roles.createdAt), asc(roles.name));
    return rows.map((row) => toRole(row.role, row.customOfApplication));
  }

  async findById(id: string): Promise<Role | null> {
    const [row] = await this.db
      .select({ role: roles, customOfApplication: customPermissionsOfApplication() })
      .from(roles)
      .where(eq(roles.id, id));
    return row ? toRole(row.role, row.customOfApplication) : null;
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
