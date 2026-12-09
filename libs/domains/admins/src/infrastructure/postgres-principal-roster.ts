import { and, asc, count, eq, isNotNull, sql } from 'drizzle-orm';
import {
  ApplicationPurgeBlockedError,
  applications,
  type Database,
  type DatabaseTransaction,
  DEFAULT_APPLICATION_ID,
  TENANT_SETTINGS,
} from '@pilo/database';
import type {
  ApplicationIdentity,
  ApplicationRemoval,
  KnownPrincipal,
  LockedPrincipalRoster,
  PrincipalApplication,
  PrincipalApplications,
  PrincipalRemoval,
  PrincipalRoster,
} from '../application/admins.types.js';
import { PRINCIPAL_DEFAULT_ROLE } from '../domain/admins.constants.js';
import type { AdminRole } from '../domain/admins.types.js';
import { ApplicationDeletionBlockedError } from '../domain/errors.js';
import { ADMIN_ROSTER_LOCK, CURRENT_ADMIN_SETTING } from './admins.constants.js';
import { adminMemberships, admins, adminSessions, adminSignInTokens } from './admins.schema.js';
import type { ApplicationDataPurger, ApplicationRoleSeeder } from './admins.types.js';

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
// says whose only owner they are, for the listing and for their removal alike (#411).
async function applicationsOf(
  tx: DatabaseTransaction,
  adminId: string,
): Promise<PrincipalApplication[]> {
  // Their memberships in every application (admin_memberships_own), nobody else's.
  await tx.execute(sql`select set_config(${CURRENT_ADMIN_SETTING}, ${adminId}, true)`);
  const rows = await tx
    .select({
      id: applications.id,
      slug: applications.slug,
      name: applications.name,
      role: adminMemberships.role,
      createdAt: applications.createdAt,
    })
    .from(adminMemberships)
    .innerJoin(applications, eq(applications.id, adminMemberships.applicationId))
    .where(eq(adminMemberships.adminId, adminId))
    .orderBy(asc(applications.name), asc(applications.id));
  const listed: PrincipalApplication[] = [];
  for (const row of rows) {
    // The owners of an application are read as that application, one after the other on the
    // transaction's single connection.
    // oxlint-disable-next-line no-await-in-loop
    listed.push({ ...row, owners: await countOwners(tx, row.id) });
  }
  return listed;
}

function membershipOf(applicationId: string, adminId: string) {
  return and(
    eq(adminMemberships.applicationId, applicationId),
    eq(adminMemberships.adminId, adminId),
  );
}

function lockedRoster(
  tx: DatabaseTransaction,
  roles: ApplicationRoleSeeder,
  data: ApplicationDataPurger,
): LockedPrincipalRoster {
  const actIn = (applicationId: string) => actInApplication(tx, applicationId);

  // Their memberships in every application (admin_memberships_own).
  const membershipsOf = async (adminId: string): Promise<number> => {
    await tx.execute(sql`select set_config(${CURRENT_ADMIN_SETTING}, ${adminId}, true)`);
    const [left] = await tx
      .select({ memberships: count() })
      .from(adminMemberships)
      .where(eq(adminMemberships.adminId, adminId));
    return left?.memberships ?? 0;
  };

  return {
    async createApplication(application): Promise<boolean> {
      const created = await tx
        .insert(applications)
        .values(application)
        .onConflictDoNothing({ target: applications.slug })
        .returning({ id: applications.id });
      if (created.length === 0) {
        return false;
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
      const sessions = await tx
        .delete(adminSessions)
        .where(eq(adminSessions.adminId, adminId))
        .returning({ id: adminSessions.id });
      const signInTokens = await tx
        .delete(adminSignInTokens)
        .where(eq(adminSignInTokens.adminId, adminId))
        .returning({ tokenHash: adminSignInTokens.tokenHash });
      const administered = await applicationsOf(tx, adminId);
      for (const { id } of administered) {
        // Each membership is deleted as its application, one after the other on the transaction's
        // single connection.
        // oxlint-disable-next-line no-await-in-loop
        await actIn(id);
        // oxlint-disable-next-line no-await-in-loop
        await tx.delete(adminMemberships).where(membershipOf(id, adminId));
      }
      // Somebody the operator manages only: an admin who signs in with a password stays.
      await tx.delete(admins).where(and(eq(admins.id, adminId), isNotNull(admins.externalId)));
      return {
        applications: administered.length,
        sessions: sessions.length,
        signInTokens: signInTokens.length,
      };
    },

    async findApplication(applicationId): Promise<ApplicationIdentity | null> {
      const [row] = await tx
        .select({ slug: applications.slug })
        .from(applications)
        .where(eq(applications.id, applicationId));
      return row ? { slug: row.slug, isDefault: applicationId === DEFAULT_APPLICATION_ID } : null;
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
      let principals = 0;
      for (const { id } of people) {
        // One person after the other, on the transaction's single connection.
        // oxlint-disable-next-line no-await-in-loop
        if ((await membershipsOf(id)) === 0) {
          // With their sessions and sign-in tokens (foreign keys on delete cascade).
          // oxlint-disable-next-line no-await-in-loop
          await tx.delete(admins).where(eq(admins.id, id));
          principals += 1;
        }
      }
      await tx.delete(applications).where(eq(applications.id, applicationId));
      return { rows, jobs, principals };
    },
  };
}
