import { and, asc, count, eq, isNotNull, notExists, sql } from 'drizzle-orm';
import {
  ApplicationPurgeBlockedError,
  applications,
  type Database,
  type DatabaseTransaction,
  DEFAULT_APPLICATION_ID,
  TENANT_SETTINGS,
} from '@pilo/database';
import type {
  ApplicationGroupRemoval,
  ApplicationIdentity,
  ApplicationRemoval,
  ClearedRoles,
  EndedAccess,
  KnownPrincipal,
  LockedPrincipalRoster,
  PrincipalApplication,
  PrincipalApplications,
  PrincipalRemoval,
  PrincipalRoster,
} from '../application/admins.types.js';
import { PRINCIPAL_DEFAULT_ROLE } from '../domain/admins.constants.js';
import type { AdminRole, ApplicationGroupState } from '../domain/admins.types.js';
import { ApplicationDeletionBlockedError } from '../domain/errors.js';
import { ADMIN_ROSTER_LOCK, CURRENT_ADMIN_SETTING } from './admins.constants.js';
import {
  adminMemberships,
  admins,
  adminSessions,
  adminSignInTokens,
  applicationGroupApplications,
  applicationGroupMemberships,
  applicationGroups,
} from './admins.schema.js';
import type { ApplicationDataPurger, ApplicationRoleSeeder } from './admins.types.js';
import { effectiveApplicationsOf } from './effective-applications.js';

// The operator's changes (ADR-022 § 5), each in one transaction under the advisory lock the
// console's own role changes take: an application keeps an owner whoever changes its admins, and
// an application is stored with its roles and its owner or not at all. The operator acts on any
// application, so each statement runs for the application it names: the setting row level
// security reads is set for the transaction, never bypassed.
export class PostgresPrincipalRoster implements PrincipalRoster {
  constructor(
    private readonly db: Database,
    private readonly roles: ApplicationRoleSeeder,
    private readonly data: ApplicationDataPurger,
  ) {}

  locked<T>(work: (roster: LockedPrincipalRoster) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ADMIN_ROSTER_LOCK}))`);
      return work(lockedRoster(tx, this.roles, this.data));
    });
  }

  find(externalId: string): Promise<PrincipalApplications | null> {
    return this.db.transaction(async (tx) => {
      const [person] = await tx
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.externalId, externalId));
      if (!person) {
        return null;
      }
      return { adminId: person.id, applications: await applicationsOf(tx, person.id) };
    });
  }
}

// The following statements of the transaction run for this application.
function actInApplication(tx: DatabaseTransaction, applicationId: string) {
  return tx.execute(
    sql`select set_config(${TENANT_SETTINGS.applicationId}, ${applicationId}, true)`,
  );
}

async function countOwners(tx: DatabaseTransaction, applicationId: string): Promise<number> {
  await actInApplication(tx, applicationId);
  const [row] = await tx
    .select({ owners: count() })
    .from(adminMemberships)
    .where(
      and(eq(adminMemberships.applicationId, applicationId), eq(adminMemberships.role, 'owner')),
    );
  return row?.owners ?? 0;
}

// The applications a person administers, by name, each with its owners' count: the one read that
// says whose only owner they are, for the listing and for their removal alike (#411). An
// application outside any group is theirs by their role in it; a grouped one by their role in
// its group and by nothing else (ADR-022 § 9): a role left in the application itself is not read.
async function applicationsOf(
  tx: DatabaseTransaction,
  adminId: string,
): Promise<PrincipalApplication[]> {
  const rows = await effectiveApplicationsOf(tx, adminId);
  const groupOwners = new Map<string, number>();
  const listed: PrincipalApplication[] = [];
  for (const { groupId, ...row } of rows) {
    // The owners of an application are read as that application, those of a group once, one
    // after the other on the transaction's single connection.
    /* oxlint-disable no-await-in-loop */
    if (groupId === null) {
      listed.push({ ...row, owners: await countOwners(tx, row.id) });
    } else {
      const owners = groupOwners.get(groupId) ?? (await groupOwnerIds(tx, groupId)).length;
      groupOwners.set(groupId, owners);
      listed.push({ ...row, owners });
    }
    /* oxlint-enable no-await-in-loop */
  }
  return listed;
}

async function groupOwnerIds(tx: DatabaseTransaction, groupId: string): Promise<string[]> {
  const rows = await tx
    .select({ adminId: applicationGroupMemberships.adminId })
    .from(applicationGroupMemberships)
    .where(
      and(
        eq(applicationGroupMemberships.groupId, groupId),
        eq(applicationGroupMemberships.role, 'owner'),
      ),
    )
    .orderBy(asc(applicationGroupMemberships.adminId));
  return rows.map((row) => row.adminId);
}

function membershipOf(applicationId: string, adminId: string) {
  return and(
    eq(adminMemberships.applicationId, applicationId),
    eq(adminMemberships.adminId, adminId),
  );
}

function groupMembershipOf(groupId: string, adminId: string) {
  return and(
    eq(applicationGroupMemberships.groupId, groupId),
    eq(applicationGroupMemberships.adminId, adminId),
  );
}

function lockedRoster(
  tx: DatabaseTransaction,
  roles: ApplicationRoleSeeder,
  data: ApplicationDataPurger,
): LockedPrincipalRoster {
  const actIn = (applicationId: string) => actInApplication(tx, applicationId);

  // Every console session and one-time sign-in token of a person.
  const endAccess = async (adminId: string): Promise<EndedAccess> => {
    const sessions = await tx
      .delete(adminSessions)
      .where(eq(adminSessions.adminId, adminId))
      .returning({ id: adminSessions.id });
    const signInTokens = await tx
      .delete(adminSignInTokens)
      .where(eq(adminSignInTokens.adminId, adminId))
      .returning({ tokenHash: adminSignInTokens.tokenHash });
    return { sessions: sessions.length, signInTokens: signInTokens.length };
  };

  // What a person still holds: their memberships in every application (admin_memberships_own)
  // and their roles in groups. Somebody who holds a role in a group is never removed for having
  // left an application: the group's roles would go with them.
  const membershipsOf = async (adminId: string): Promise<number> => {
    await tx.execute(sql`select set_config(${CURRENT_ADMIN_SETTING}, ${adminId}, true)`);
    const [left] = await tx
      .select({ memberships: count() })
      .from(adminMemberships)
      .where(eq(adminMemberships.adminId, adminId));
    const [inGroups] = await tx
      .select({ memberships: count() })
      .from(applicationGroupMemberships)
      .where(eq(applicationGroupMemberships.adminId, adminId));
    return (left?.memberships ?? 0) + (inGroups?.memberships ?? 0);
  };

  // Removes the people among these who hold nothing any more, with their sessions and sign-in
  // tokens (foreign keys on delete cascade). Never an admin who signs in with a password.
  const removeLeftWithout = async (adminIds: readonly string[]): Promise<number> => {
    let removed = 0;
    for (const id of adminIds) {
      // One person after the other, on the transaction's single connection.
      /* oxlint-disable no-await-in-loop */
      if ((await membershipsOf(id)) === 0) {
        const gone = await tx
          .delete(admins)
          .where(and(eq(admins.id, id), isNotNull(admins.externalId)))
          .returning({ id: admins.id });
        removed += gone.length;
      }
      /* oxlint-enable no-await-in-loop */
    }
    return removed;
  };

  return {
    async createApplication(application, groupId): Promise<boolean> {
      const created = await tx
        .insert(applications)
        .values(application)
        .onConflictDoNothing({ target: applications.slug })
        .returning({ id: applications.id });
      if (created.length === 0) {
        return false;
      }
      if (groupId !== undefined) {
        await tx.insert(applicationGroupApplications).values({
          groupedApplicationId: application.id,
          groupId,
          createdAt: application.createdAt,
        });
      }
      await actIn(application.id);
      await roles.seed(tx, application.id, application.createdAt);
      return true;
    },

    async hasApplication(applicationId): Promise<boolean> {
      const rows = await tx
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.id, applicationId));
      return rows.length > 0;
    },

    async findPrincipalId(externalId): Promise<string | null> {
      const [row] = await tx
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.externalId, externalId));
      return row?.id ?? null;
    },

    async findPrincipal(externalId): Promise<KnownPrincipal | null> {
      const [row] = await tx
        .select({ id: admins.id, email: admins.email, name: admins.name })
        .from(admins)
        .where(eq(admins.externalId, externalId));
      return row ?? null;
    },

    async addPrincipal(id, profile, now): Promise<void> {
      await tx.insert(admins).values({
        id,
        ...profile,
        role: PRINCIPAL_DEFAULT_ROLE,
        passwordHash: null,
        createdAt: now,
        updatedAt: now,
        lastSignedInAt: null,
      });
    },

    async describePrincipal(id, profile, now): Promise<void> {
      await tx
        .update(admins)
        .set({ email: profile.email, name: profile.name, updatedAt: now })
        .where(eq(admins.id, id));
    },

    async roleIn(applicationId, adminId): Promise<AdminRole | null> {
      await actIn(applicationId);
      const [row] = await tx
        .select({ role: adminMemberships.role })
        .from(adminMemberships)
        .where(membershipOf(applicationId, adminId));
      return row?.role ?? null;
    },

    countOwners(applicationId): Promise<number> {
      return countOwners(tx, applicationId);
    },

    async setRole(applicationId, adminId, role, now): Promise<void> {
      await actIn(applicationId);
      await tx
        .insert(adminMemberships)
        .values({ applicationId, adminId, role, createdAt: now })
        .onConflictDoUpdate({
          target: [adminMemberships.applicationId, adminMemberships.adminId],
          set: { role },
        });
      // The admins column keeps the default application's role, for the previous release.
      if (applicationId === DEFAULT_APPLICATION_ID) {
        await tx.update(admins).set({ role, updatedAt: now }).where(eq(admins.id, adminId));
      }
    },

    async remove(applicationId, adminId): Promise<void> {
      await actIn(applicationId);
      await tx.delete(adminMemberships).where(membershipOf(applicationId, adminId));
      if ((await membershipsOf(adminId)) === 0) {
        await tx.delete(admins).where(eq(admins.id, adminId));
      }
    },

    applicationsOf(adminId): Promise<PrincipalApplication[]> {
      return applicationsOf(tx, adminId);
    },

    async deletePrincipal(adminId): Promise<PrincipalRemoval> {
      const { sessions, signInTokens } = await endAccess(adminId);
      const administered = await applicationsOf(tx, adminId);
      for (const { id } of administered) {
        // Each membership is deleted as its application, one after the other on the transaction's
        // single connection.
        // oxlint-disable-next-line no-await-in-loop
        await actIn(id);
        // oxlint-disable-next-line no-await-in-loop
        await tx.delete(adminMemberships).where(membershipOf(id, adminId));
      }
      // Their roles in groups, and with them every application they reached through one.
      await tx
        .delete(applicationGroupMemberships)
        .where(eq(applicationGroupMemberships.adminId, adminId));
      // Somebody the operator manages only: an admin who signs in with a password stays.
      await tx.delete(admins).where(and(eq(admins.id, adminId), isNotNull(admins.externalId)));
      return { applications: administered.length, sessions, signInTokens };
    },

    async findApplication(applicationId): Promise<ApplicationIdentity | null> {
      const [row] = await tx
        .select({ slug: applications.slug, name: applications.name })
        .from(applications)
        .where(eq(applications.id, applicationId));
      return row ? { ...row, isDefault: applicationId === DEFAULT_APPLICATION_ID } : null;
    },

    async deleteApplication(applicationId): Promise<ApplicationRemoval> {
      await actIn(applicationId);
      // The people the operator manages among its admins: an admin with a password stays.
      const people = await tx
        .select({ id: admins.id })
        .from(adminMemberships)
        .innerJoin(admins, eq(admins.id, adminMemberships.adminId))
        .where(
          and(eq(adminMemberships.applicationId, applicationId), isNotNull(admins.externalId)),
        );
      // Every row carrying the application, its admins' memberships included, and its jobs.
      const { rows, jobs } = await data.purge(tx, applicationId).catch((error: unknown) => {
        throw error instanceof ApplicationPurgeBlockedError
          ? new ApplicationDeletionBlockedError(error.table, error.constraint)
          : error;
      });
      const principals = await removeLeftWithout(people.map(({ id }) => id));
      // Out of its group, whose people and roles stay as they are.
      await tx
        .delete(applicationGroupApplications)
        .where(eq(applicationGroupApplications.groupedApplicationId, applicationId));
      await tx.delete(applications).where(eq(applications.id, applicationId));
      return { rows, jobs, principals };
    },

    async findGroup(externalId): Promise<ApplicationGroupState | null> {
      const [row] = await tx
        .select()
        .from(applicationGroups)
        .where(eq(applicationGroups.externalId, externalId));
      return row ?? null;
    },

    async saveGroup(group): Promise<void> {
      await tx
        .insert(applicationGroups)
        .values(group)
        .onConflictDoUpdate({
          target: applicationGroups.id,
          set: { name: group.name, updatedAt: group.updatedAt },
        });
    },

    async deleteGroup(groupId): Promise<ApplicationGroupRemoval> {
      const members = await tx
        .delete(applicationGroupMemberships)
        .where(eq(applicationGroupMemberships.groupId, groupId))
        .returning({ adminId: applicationGroupMemberships.adminId });
      const principals = await removeLeftWithout(members.map(({ adminId }) => adminId));
      // What an application deleted around the roster left behind; a group an application still
      // names is refused by its foreign key.
      await tx
        .delete(applicationGroupApplications)
        .where(
          and(
            eq(applicationGroupApplications.groupId, groupId),
            notExists(
              tx
                .select({ id: applications.id })
                .from(applications)
                .where(eq(applications.id, applicationGroupApplications.groupedApplicationId)),
            ),
          ),
        );
      await tx.delete(applicationGroups).where(eq(applicationGroups.id, groupId));
      return { memberships: members.length, principals };
    },

    // Applications that exist: a row left by an application since deleted counts for nothing.
    async countGroupApplications(groupId): Promise<number> {
      const [row] = await tx
        .select({ applications: count() })
        .from(applicationGroupApplications)
        .innerJoin(
          applications,
          eq(applications.id, applicationGroupApplications.groupedApplicationId),
        )
        .where(eq(applicationGroupApplications.groupId, groupId));
      return row?.applications ?? 0;
    },

    async groupOf(applicationId): Promise<ApplicationGroupState | null> {
      const [row] = await tx
        .select({ group: applicationGroups })
        .from(applicationGroupApplications)
        .innerJoin(
          applicationGroups,
          eq(applicationGroups.id, applicationGroupApplications.groupId),
        )
        .where(eq(applicationGroupApplications.groupedApplicationId, applicationId));
      return row?.group ?? null;
    },

    async groupRoleOf(groupId, adminId): Promise<AdminRole | null> {
      const [row] = await tx
        .select({ role: applicationGroupMemberships.role })
        .from(applicationGroupMemberships)
        .where(groupMembershipOf(groupId, adminId));
      return row?.role ?? null;
    },

    groupOwnerIds(groupId): Promise<string[]> {
      return groupOwnerIds(tx, groupId);
    },

    async setGroupRole(groupId, adminId, role, now): Promise<void> {
      await tx
        .insert(applicationGroupMemberships)
        .values({ groupId, adminId, role, createdAt: now })
        .onConflictDoUpdate({
          target: [applicationGroupMemberships.groupId, applicationGroupMemberships.adminId],
          set: { role },
        });
    },

    async removeFromGroup(groupId, adminId): Promise<EndedAccess> {
      await tx.delete(applicationGroupMemberships).where(groupMembershipOf(groupId, adminId));
      const ended = await endAccess(adminId);
      await removeLeftWithout([adminId]);
      return ended;
    },

    async setApplicationGroup(applicationId, groupId, now): Promise<void> {
      if (groupId === null) {
        await tx
          .delete(applicationGroupApplications)
          .where(eq(applicationGroupApplications.groupedApplicationId, applicationId));
        return;
      }
      await tx
        .insert(applicationGroupApplications)
        .values({ groupedApplicationId: applicationId, groupId, createdAt: now })
        .onConflictDoUpdate({
          target: applicationGroupApplications.groupedApplicationId,
          set: { groupId, createdAt: now },
        });
    },

    async clearRoles(applicationId): Promise<ClearedRoles> {
      await actIn(applicationId);
      const members = await tx
        .delete(adminMemberships)
        .where(eq(adminMemberships.applicationId, applicationId))
        .returning({ adminId: adminMemberships.adminId });
      const principals = await removeLeftWithout(members.map(({ adminId }) => adminId));
      return { memberships: members.length, principals };
    },
  };
}
